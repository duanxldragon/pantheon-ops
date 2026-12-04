package cmdb

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"testing"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"

	"gorm.io/driver/mysql"
	"gorm.io/gorm"
)

type dryRunCMDBConnPool struct{}

func (dryRunCMDBConnPool) PrepareContext(context.Context, string) (*sql.Stmt, error) {
	return nil, errors.New("not implemented")
}
func (dryRunCMDBConnPool) ExecContext(context.Context, string, ...interface{}) (sql.Result, error) {
	return nil, errors.New("not implemented")
}
func (dryRunCMDBConnPool) QueryContext(context.Context, string, ...interface{}) (*sql.Rows, error) {
	return nil, errors.New("not implemented")
}
func (dryRunCMDBConnPool) QueryRowContext(context.Context, string, ...interface{}) *sql.Row {
	return nil
}
func (p dryRunCMDBConnPool) BeginTx(context.Context, *sql.TxOptions) (gorm.ConnPool, error) {
	return p, nil
}
func (dryRunCMDBConnPool) Commit() error   { return nil }
func (dryRunCMDBConnPool) Rollback() error { return nil }

func openDryRunCMDB(t *testing.T) (*gorm.DB, *[]string) {
	t.Helper()
	db, err := gorm.Open(mysql.New(mysql.Config{
		Conn:                      dryRunCMDBConnPool{},
		SkipInitializeWithVersion: true,
	}), &gorm.Config{DryRun: true, SkipDefaultTransaction: true})
	if err != nil {
		t.Fatalf("open dryrun gorm db: %v", err)
	}
	var sqls []string
	if err := db.Callback().Update().After("gorm:update").Register("test:capture_update", func(tx *gorm.DB) {
		sqls = append(sqls, tx.Statement.SQL.String())
	}); err != nil {
		t.Fatalf("register update callback: %v", err)
	}
	return db, &sqls
}

func TestCMDBCapabilityUpdatesIncrementStateVersion(t *testing.T) {
	t.Run("WriteDeployHostResult", func(t *testing.T) {
		db, sqls := openDryRunCMDB(t)
		capSvc := NewDeployCMDBCapability(db)
		if err := capSvc.WriteDeployHostResult(DeployHostWritebackRequest{
			HostID: 42,
			Status: "online",
			Actor:  "deploy",
		}); err != nil {
			t.Fatalf("WriteDeployHostResult failed: %v", err)
		}
		if len(*sqls) == 0 || !strings.Contains((*sqls)[0], "`state_version`=state_version + 1") {
			t.Fatalf("expected state_version increment in WriteDeployHostResult SQL, got %v", *sqls)
		}
	})

	t.Run("Unbind", func(t *testing.T) {
		db, sqls := openDryRunCMDB(t)
		capSvc := NewDeployCMDBCapability(db)
		// DryRun has RowsAffected==0 so Unbind returns classifyOwnershipUnbindFailure error,
		// but the UPDATE SQL is already captured by the callback.
		_ = capSvc.Unbind(context.Background(), bizcap.UnbindOwnershipRequest{
			BusinessScopeID: 7,
			HostID:          42,
			Actor:           "admin",
		})
		if len(*sqls) == 0 || !strings.Contains((*sqls)[0], "`state_version`=state_version + 1") {
			t.Fatalf("expected state_version increment in Unbind SQL, got %v", *sqls)
		}
	})
}
