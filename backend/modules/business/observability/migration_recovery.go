package observability

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"

	"gorm.io/gorm"
)

//go:embed migrations/000037_o4_business_tenant_workspace.*.sql migrations/000046_ops_business_table_prefix_b.*.sql
var o4MigrationFiles embed.FS

// legacyQueryTableNames maps the post-000046 names back to the names 000037
// still creates. They are used only to validate an upgrade or a recovery
// before the rename has been applied.
var legacyQueryTableNames = map[string]string{
	datasourceTableName:                   legacyDatasourceTable,
	"biz_observability_query_history":     "obs_query_history",
	"biz_observability_saved_view":        "obs_saved_view",
	"biz_observability_query_budget":      "obs_query_owner_budget",
	"biz_observability_schema_capability": "obs_schema_capability",
}

var legacyDatasourceIndexNames = map[string]string{
	"idx_biz_observability_datasource_dept_id":    "idx_obs_prometheus_datasource_dept_id",
	"idx_biz_observability_datasource_deleted_at": "idx_obs_prometheus_datasource_deleted_at",
}

func queryWorkspaceLegacyNamedShapes() map[string]tableShape {
	shapes := queryWorkspaceShapes()
	out := make(map[string]tableShape, len(shapes))
	for name, shape := range shapes {
		oldName, ok := legacyQueryTableNames[name]
		if !ok {
			continue
		}
		if name == datasourceTableName {
			indexes := make(map[string]expectedIndex, len(shape.Indexes))
			for index, expected := range shape.Indexes {
				if renamed, ok := legacyDatasourceIndexNames[index]; ok {
					index = renamed
				}
				indexes[index] = expected
			}
			shape.Indexes = indexes
		}
		out[oldName] = shape
	}
	return out
}

// O4RecoveryOwnership records the scope of a migration ownership claim.
type O4RecoveryOwnership struct {
	Database                string `json:"database"`
	BeforeDatasourceSHA256  string `json:"beforeDatasourceSha256"`
	QuiescenceReceiptSHA256 string `json:"quiescenceReceiptSha256"`
	ExclusiveWritersStopped bool   `json:"exclusiveWritersStopped"`
}

// O4RecoveryReceipt describes the before/after state of a completed recovery.
type O4RecoveryReceipt struct {
	Database                string    `json:"database"`
	BeforeVersion           uint64    `json:"beforeVersion"`
	BeforeDirty             bool      `json:"beforeDirty"`
	AfterVersion            uint64    `json:"afterVersion"`
	AfterDirty              bool      `json:"afterDirty"`
	DatasourceSHA256        string    `json:"datasourceSha256"`
	MigrationSHA256         string    `json:"migrationSha256"`
	QuiescenceReceiptSHA256 string    `json:"quiescenceReceiptSha256"`
	RecoveredAt             time.Time `json:"recoveredAt"`
}

var disposableO4Database = regexp.MustCompile(`^ops_p0_acceptance_testo4_[a-z0-9_]+_[0-9]{19}_[0-9]{4}$`)
var o4DigestPattern = regexp.MustCompile(`^[a-f0-9]{64}$`)

func legacyDatasourceShape() tableShape {
	shape := queryWorkspaceLegacyNamedShapes()[legacyDatasourceTable]
	delete(shape.Columns, "tenant_id")
	delete(shape.Columns, "revision")
	delete(shape.Indexes, "idx_datasource_tenant_name")
	delete(shape.Indexes, "idx_datasource_tenant_id")
	delete(shape.Indexes, "idx_datasource_tenant_default")
	shape.Indexes["idx_obs_prometheus_datasource_name"] = expectedIndex{Columns: []string{"name"}, Unique: true}
	return shape
}

// Known partial37 states are whole DDL steps, never guessed column repairs.
func validateO4PartialSchema(db *gorm.DB) error {
	for table, shape := range queryWorkspaceLegacyNamedShapes() {
		if err := validateSingleO4PartialTable(db, table, shape); err != nil {
			return err
		}
	}
	return nil
}

func validateSingleO4PartialTable(db *gorm.DB, table string, shape tableShape) error {
	columns, indexes, err := inspectQueryTable(db, table)
	if err != nil {
		return err
	}
	if len(columns) == 0 {
		return nil
	}
	if table == legacyDatasourceTable {
		shape, err = adjustPartialLegacyDatasourceShape(shape, columns, indexes)
		if err != nil {
			return err
		}
	}
	return validateQueryTable(db, table, shape, true)
}

func adjustPartialLegacyDatasourceShape(shape tableShape, columns []schemaColumn, indexes []schemaIndex) (tableShape, error) {
	hasTenant, hasRevision := false, false
	for _, column := range columns {
		hasTenant = hasTenant || column.Name == "tenant_id"
		hasRevision = hasRevision || column.Name == "revision"
	}
	if hasRevision && !hasTenant {
		return shape, ErrQuerySchema
	}
	if !hasTenant {
		delete(shape.Columns, "tenant_id")
	}
	if !hasRevision {
		delete(shape.Columns, "revision")
	}
	for _, index := range indexes {
		if index.Name == "idx_obs_prometheus_datasource_name" {
			shape.Indexes[index.Name] = expectedIndex{Columns: []string{"name"}, Unique: true}
		}
	}
	return shape, nil
}

// DatasourceRetentionSHA256 hashes legacy data/ciphertext without exposing any
// field value. New ownership/revision columns are excluded from this invariant.
func DatasourceRetentionSHA256(db *gorm.DB) (string, error) {
	if db == nil {
		return "", ErrQuerySchema
	}
	table := datasourceTableName
	if !db.Migrator().HasTable(table) && db.Migrator().HasTable(legacyDatasourceTable) {
		table = legacyDatasourceTable
	}
	if !db.Migrator().HasTable(table) {
		sum := sha256.Sum256(nil)
		return hex.EncodeToString(sum[:]), nil
	}
	var rows []map[string]interface{}
	// gorm-sql-literal:allow table 只能是本文件两个包级常量（datasourceTableName / legacyDatasourceTable），由 HasTable 探测结果二选一，不来自请求输入
	if err := db.Table(table).Select("id,dept_id,name,type,url,access_mode,username,password,bearer_token,timeout,is_default,status,last_checked,created_at,updated_at,created_by,deleted_at").Order("id").Find(&rows).Error; err != nil {
		return "", ErrQuerySchema
	}
	hash := sha256.New()
	for _, row := range rows {
		bytes, err := json.Marshal(row)
		if err != nil {
			return "", ErrQuerySchema
		}
		_, _ = hash.Write(bytes)
		_, _ = hash.Write([]byte{10})
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}
func executeO4SQL(ctx context.Context, connection *sql.Conn, body []byte) error {
	// This repository-owned recipe has no routines or literals containing
	// semicolons, delimiter changes or external SQL input.
	var lines []string
	for _, line := range strings.Split(string(body), "\n") {
		if !strings.HasPrefix(strings.TrimSpace(line), "--") {
			lines = append(lines, line)
		}
	}
	for step, statement := range strings.Split(strings.Join(lines, "\n"), ";") {
		if strings.TrimSpace(statement) == "" {
			continue
		}
		if _, err := connection.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("%w:step_%d", ErrQuerySchema, step)
		}
	}
	return nil
}

var queryWorkspaceReplayFiles = []string{
	"migrations/000037_o4_business_tenant_workspace.up.sql",
	"migrations/000046_ops_business_table_prefix_b.up.sql",
}

// replayQueryWorkspaceSQL applies 000037 and the 000046 rename in order. The
// rename is part of every path that replays 000037, otherwise the legacy names
// would come back without their owning models. Already-renamed schemas return
// early: replaying 000037 on top of them would create empty legacy duplicates
// that the guarded 000046 then skips.
func replayQueryWorkspaceSQL(ctx context.Context, db *gorm.DB, connection *sql.Conn) error {
	renamed := 0
	shapes := queryWorkspaceShapes()
	for table := range shapes {
		if db.Migrator().HasTable(table) {
			renamed++
		}
	}
	if renamed == len(shapes) {
		return nil
	}
	if renamed != 0 {
		return ErrQuerySchema
	}
	for _, name := range queryWorkspaceReplayFiles {
		body, err := o4MigrationFiles.ReadFile(name)
		if err != nil {
			return ErrQuerySchema
		}
		if err := executeO4SQL(ctx, connection, body); err != nil {
			return err
		}
	}
	return nil
}

func validO4RecoveryOwnership(db *gorm.DB, ownership O4RecoveryOwnership) bool {
	return db != nil &&
		disposableO4Database.MatchString(ownership.Database) &&
		ownership.ExclusiveWritersStopped &&
		o4DigestPattern.MatchString(ownership.BeforeDatasourceSHA256) &&
		o4DigestPattern.MatchString(ownership.QuiescenceReceiptSHA256)
}

func computeO4ReplayDigest() (string, error) {
	hash := sha256.New()
	for _, name := range queryWorkspaceReplayFiles {
		body, err := o4MigrationFiles.ReadFile(name)
		if err != nil {
			return "", ErrQuerySchema
		}
		_, _ = hash.Write(body)
		_, _ = hash.Write([]byte{10})
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func verifyO4PreReplayState(db *gorm.DB, actual string, ownership O4RecoveryOwnership, receipt *O4RecoveryReceipt) (string, error) {
	var state []struct {
		Version uint64
		Dirty   bool
	}
	if err := db.Raw("SELECT version,dirty FROM schema_migrations").Scan(&state).Error; err != nil || len(state) != 1 || state[0].Version != 37 || !state[0].Dirty {
		return "", ErrQuerySchema
	}
	*receipt = O4RecoveryReceipt{Database: actual, BeforeVersion: 37, BeforeDirty: true, QuiescenceReceiptSHA256: ownership.QuiescenceReceiptSHA256}
	before, err := DatasourceRetentionSHA256(db)
	if err != nil || before != ownership.BeforeDatasourceSHA256 {
		return "", ErrQuerySchema
	}
	// Dirty 37 and a renamed table contradict each other; refuse instead of
	// replaying 000037 into a half-renamed schema.
	for table := range queryWorkspaceShapes() {
		if db.Migrator().HasTable(table) {
			return "", ErrQuerySchema
		}
	}
	if err := validateO4PartialSchema(db); err != nil {
		return "", err
	}
	return before, nil
}

func finalizeO4Replay(ctx context.Context, db *gorm.DB, conn *sql.Conn, before string) (string, error) {
	if err := replayQueryWorkspaceSQL(ctx, db, conn); err != nil {
		return "", err
	}
	if err := queryWorkspaceShapeReady(db); err != nil {
		return "", err
	}
	var capability SchemaCapability
	if err := db.Where("capability = ? AND version=2", QueryWorkspaceCapability).First(&capability).Error; err != nil {
		return "", ErrQuerySchema
	}
	after, err := DatasourceRetentionSHA256(db)
	if err != nil || after != before {
		return "", ErrQuerySchema
	}
	// Narrow equivalent of Force37, guarded by the exact original dirty state.
	result := db.WithContext(ctx).Exec("UPDATE schema_migrations SET dirty=false WHERE version=37 AND dirty=true")
	if result.Error != nil || result.RowsAffected != 1 {
		return "", ErrQuerySchema
	}
	if err := QueryWorkspaceReady(db); err != nil {
		return "", err
	}
	return after, nil
}

// RecoverO4Migration37 is never called by ordinary startup. It accepts only an
// explicitly owned disposable fixture, holds cooperative exclusivity, preserves
// dirty37 on every failure, and marks clean only after full shape/data checks.
func RecoverO4Migration37(ctx context.Context, db *gorm.DB, ownership O4RecoveryOwnership) (O4RecoveryReceipt, error) {
	var receipt O4RecoveryReceipt
	if !validO4RecoveryOwnership(db, ownership) {
		return receipt, ErrQuerySchema
	}
	var actual string
	if err := db.Raw("SELECT DATABASE()").Scan(&actual).Error; err != nil || actual != ownership.Database {
		return receipt, ErrQuerySchema
	}
	sqlDB, err := db.DB()
	if err != nil {
		return receipt, ErrQuerySchema
	}
	conn, err := sqlDB.Conn(ctx)
	if err != nil {
		return receipt, ErrQuerySchema
	}
	defer func() { _ = conn.Close() }()
	lockHash := sha256.Sum256([]byte(actual))
	lockName := "o4-recovery:" + hex.EncodeToString(lockHash[:20])
	var acquired int
	if err := conn.QueryRowContext(ctx, "SELECT GET_LOCK(?,0)", lockName).Scan(&acquired); err != nil || acquired != 1 {
		return receipt, ErrQuerySchema
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_, _ = conn.ExecContext(cleanup, "SELECT RELEASE_LOCK(?)", lockName)
	}()
	before, err := verifyO4PreReplayState(db, actual, ownership, &receipt)
	if err != nil {
		return receipt, err
	}
	migrationDigest, err := computeO4ReplayDigest()
	if err != nil {
		return receipt, err
	}
	receipt.MigrationSHA256 = migrationDigest
	after, err := finalizeO4Replay(ctx, db, conn, before)
	if err != nil {
		return receipt, err
	}
	receipt.AfterVersion = 37
	receipt.AfterDirty = false
	receipt.DatasourceSHA256 = after
	receipt.RecoveredAt = time.Now().UTC()
	return receipt, nil
}
