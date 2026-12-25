package host

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"time"

	bizcap "github.com/duanxldragon/pantheon-base/backend/modules/business/capability"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/tenantcontext"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/impexp"

	"gorm.io/datatypes"
	"gorm.io/gorm"
)

// maxHostExportRows 限制单次主机资产导出的最大行数（var 便于测试降低阈值）。
var maxHostExportRows = 10000

const (
	importMsgParamInvalid    = "param.invalid"
	importErrParamInvalidKey = "common.param_invalid"
)

var hostImportStatuses = map[string]struct{}{
	"pending":     {},
	"assigned":    {},
	"online":      {},
	"offline":     {},
	"maintenance": {},
}

type hostImportRow struct {
	RowNumber         int
	Hostname          string
	IP                string
	SSHPort           int
	OS                string
	OSVersion         string
	CPUCores          int
	MemoryGB          float64
	DiskGB            float64
	Labels            []LabelEntry
	BusinessScopeID   uint64
	BusinessScopeCode string
	BusinessScopeName string
	DeptID            uint64
	Owner             string
	Status            string
	Remark            string
	Existing          *Host
}

func hostImportExportHeaders() []string {
	return []string{
		"hostname",
		"ip",
		"sshPort",
		"os",
		"osVersion",
		"cpuCores",
		"memoryGb",
		"diskGb",
		"labels",
		"businessScopeCode",
		"deptId",
		"owner",
		"status",
		"remark",
	}
}

// Export 导出当前数据范围与筛选条件内的主机资产。
func (s *HostService) Export(query HostListQuery, dataScope *common.DataScopeReq) (*impexp.CSVFile, error) {
	if s.db == nil {
		return nil, common.NewBadRequest("database.not_initialized")
	}

	db, err := s.filteredHostQuery(query, dataScope)
	if err != nil {
		return nil, err
	}
	ordered, err := applyHostListOrder(db, query)
	if err != nil {
		return nil, err
	}

	var hosts []Host
	if err := ordered.Limit(maxHostExportRows).Find(&hosts).Error; err != nil {
		return nil, err
	}

	rows := make([][]string, 0, len(hosts))
	for i := range hosts {
		rows = append(rows, []string{
			hosts[i].Hostname,
			hosts[i].IP,
			strconv.FormatInt(int64(hosts[i].SSHPort), 10),
			hosts[i].OS,
			hosts[i].OSVersion,
			strconv.FormatInt(int64(hosts[i].CPUCores), 10),
			strconv.FormatFloat(hosts[i].MemoryGB, 'f', -1, 64),
			strconv.FormatFloat(hosts[i].DiskGB, 'f', -1, 64),
			formatHostExportLabels(hosts[i].LabelValues),
			hosts[i].BusinessScopeCode,
			strconv.FormatUint(hosts[i].DeptID, 10),
			hosts[i].Owner,
			hosts[i].Status,
			hosts[i].Remark,
		})
	}

	return &impexp.CSVFile{
		Filename: "cmdb-host-export.csv",
		Headers:  hostImportExportHeaders(),
		Rows:     rows,
	}, nil
}

func formatHostExportLabels(raw datatypes.JSON) string {
	if len(raw) == 0 {
		return ""
	}
	var labels []LabelEntry
	if err := json.Unmarshal(raw, &labels); err != nil {
		return ""
	}
	items := make([]string, 0, len(labels))
	for _, label := range labels {
		items = append(items, label.Key+"="+label.Val)
	}
	return strings.Join(items, "; ")
}

// BuildImportTemplate 构建主机导入 CSV 模板。
func (s *HostService) BuildImportTemplate() *impexp.CSVFile {
	return &impexp.CSVFile{
		Filename: "cmdb-host-import-template.csv",
		Headers:  hostImportExportHeaders(),
		Rows: [][]string{
			{"#说明：保留第一行表头；hostname/ip/os 必填；labels 多个用 \"; \" 分隔（key=val）；businessScopeCode 对应业务域编码；status 取值 pending/assigned/online/offline/maintenance，留空默认 pending。导入前请把示例 ip 换成真实地址。", "", "", "", "", "", "", "", "", "", "", "", "", ""},
			// 示例 ip 取 RFC 5737 TEST-NET-1 文档专用段（192.0.2.0/24），不可路由，
			// 避免模板里出现能被当真实主机使用的内网地址。
			{"web-01", "192.0.2.10", "22", "linux", "Ubuntu 22.04", "4", "8", "100", "env=prod; region=cn-east-1", "volcano-prod", "0", "ops", "pending", ""},
		},
	}
}

// Import 解析并校验主机 CSV，在全部记录合法后通过单一事务创建或更新主机。
// Preview validates a host CSV upload without writing any rows. It shares the
// same parser and tenant/DataScope checks as Import so the preview cannot
// promise an import that would later be rejected.
func (s *HostService) Preview(records [][]string, dataScope *common.DataScopeReq) (*ImportPreview, error) {
	result, rows, err := s.prepareHostImport(records, dataScope)
	if err != nil {
		return nil, err
	}
	preview := &ImportPreview{
		Total:  len(rows),
		Errors: make([]ImportRowError, 0, len(result.Errors)),
	}
	errorRows := make(map[int]bool, len(result.Errors))
	for _, item := range result.Errors {
		if item.Row > 0 {
			errorRows[item.Row] = true
		}
		preview.Errors = append(preview.Errors, ImportRowError{
			Row:     item.Row,
			Field:   item.Field,
			Message: item.Message,
		})
	}
	preview.Failed = len(errorRows)
	if preview.Failed == 0 && result.Failed > 0 {
		// File/header-level errors carry row 0 and are still failures.
		preview.Failed = result.Failed
	}
	for i := range rows {
		if errorRows[rows[i].RowNumber] {
			continue
		}
		if rows[i].Existing != nil {
			preview.Update++
		} else {
			preview.Create++
		}
	}
	return preview, nil
}

func (s *HostService) Import(records [][]string, dataScope *common.DataScopeReq, createdBy string) (*impexp.ImportResult, error) {
	result, rows, err := s.prepareHostImport(records, dataScope)
	if err != nil {
		return nil, err
	}
	if result.Failed > 0 {
		return result, nil
	}
	if err := s.applyHostImportRows(result, rows, createdBy); err != nil {
		return nil, err
	}
	result.Applied = true
	return result, nil
}

func (s *HostService) prepareHostImport(records [][]string, dataScope *common.DataScopeReq) (*impexp.ImportResult, []hostImportRow, error) {
	result := &impexp.ImportResult{
		Applied: false,
		Errors:  []impexp.ImportError{},
	}
	if s.db == nil {
		return nil, nil, common.ErrDatabaseNotInitialized
	}
	if len(records) == 0 {
		impexp.AppendImportError(result, 0, "file", "import.file.empty")
		return result, nil, nil
	}

	headerIndex := impexp.BuildHeaderIndex(records)
	impexp.RequireHeaders(result, headerIndex, "hostname", "ip", "os")
	if result.Failed > 0 {
		return result, nil, nil
	}

	existingByIP, err := s.loadHostsForImport(dataScope)
	if err != nil {
		return nil, nil, err
	}
	tenantIPs, err := s.loadTenantHostIPsForImport()
	if err != nil {
		return nil, nil, err
	}
	scopeCodes := extractHostImportScopeCodes(records, headerIndex)
	scopesByCode, err := s.loadHostImportScopes(scopeCodes, dataScope)
	if err != nil {
		return nil, nil, err
	}

	rows := parseHostImportRows(records, headerIndex, result, existingByIP, tenantIPs, scopesByCode, dataScope)
	return result, rows, nil
}

func (s *HostService) loadHostsForImport(dataScope *common.DataScopeReq) (map[string]*Host, error) {
	var hosts []Host
	if err := s.hostQuery(dataScope).Find(&hosts).Error; err != nil {
		return nil, err
	}
	existingByIP := make(map[string]*Host, len(hosts))
	for i := range hosts {
		existingByIP[hosts[i].IP] = &hosts[i]
	}
	return existingByIP, nil
}

func (s *HostService) loadTenantHostIPsForImport() (map[string]struct{}, error) {
	var ips []string
	if err := s.Scoped(s.db.Model(&Host{})).Pluck("ip", &ips).Error; err != nil {
		return nil, err
	}
	result := make(map[string]struct{}, len(ips))
	for _, ip := range ips {
		result[ip] = struct{}{}
	}
	return result, nil
}

func extractHostImportScopeCodes(records [][]string, headerIndex map[string]int) []string {
	codes := make([]string, 0)
	seen := make(map[string]struct{})
	for rowIndex := 1; rowIndex < len(records); rowIndex++ {
		code := strings.TrimSpace(impexp.ReadCSVField(records[rowIndex], headerIndex, "businessScopeCode"))
		if code == "" {
			continue
		}
		if _, ok := seen[code]; ok {
			continue
		}
		seen[code] = struct{}{}
		codes = append(codes, code)
	}
	return codes
}

func (s *HostService) loadHostImportScopes(codes []string, dataScope *common.DataScopeReq) (map[string]bizcap.BizScopeRef, error) {
	if len(codes) == 0 {
		return map[string]bizcap.BizScopeRef{}, nil
	}
	if !s.ownershipIntegrationEnabled() || s.bizScopeReader == nil {
		return nil, fmt.Errorf("business.module_governance.integration_disabled")
	}
	return s.bizScopeReader.ResolveActiveByCodes(tenantcontext.With(context.Background(), s.TenantCtx), codes, dataScope)
}

func parseHostImportRow(
	record []string,
	headerIndex map[string]int,
	rowNumber int,
	result *impexp.ImportResult,
	scopesByCode map[string]bizcap.BizScopeRef,
	dataScope *common.DataScopeReq,
) hostImportRow {
	row := parseHostImportIdentity(record, headerIndex, rowNumber, result)
	parseHostImportCapacity(record, headerIndex, rowNumber, result, &row)
	scopeCode := strings.TrimSpace(impexp.ReadCSVField(record, headerIndex, "businessScopeCode"))
	applyHostImportScope(scopeCode, rowNumber, scopesByCode, &row, result)
	deptID := parseHostImportInt(
		impexp.ReadCSVField(record, headerIndex, "deptId"),
		rowNumber,
		"deptId",
		result,
	)
	applyHostImportDept(deptID, rowNumber, dataScope, &row, result)
	if row.Status != "" {
		if _, ok := hostImportStatuses[row.Status]; !ok {
			impexp.AppendImportError(result, rowNumber, "status", "business.cmdb.host.statusInvalid")
		}
	}
	return row
}

func parseHostImportIdentity(record []string, headerIndex map[string]int, rowNumber int, result *impexp.ImportResult) hostImportRow {
	row := hostImportRow{
		RowNumber: rowNumber,
		Hostname:  strings.TrimSpace(impexp.ReadCSVField(record, headerIndex, "hostname")),
		IP:        strings.TrimSpace(impexp.ReadCSVField(record, headerIndex, "ip")),
		OS:        strings.ToLower(strings.TrimSpace(impexp.ReadCSVField(record, headerIndex, "os"))),
		OSVersion: strings.TrimSpace(impexp.ReadCSVField(record, headerIndex, "osVersion")),
		Owner:     strings.TrimSpace(impexp.ReadCSVField(record, headerIndex, "owner")),
		Status:    strings.TrimSpace(impexp.ReadCSVField(record, headerIndex, "status")),
		Remark:    strings.TrimSpace(impexp.ReadCSVField(record, headerIndex, "remark")),
		Labels:    []LabelEntry{},
	}
	if row.Hostname == "" {
		impexp.AppendImportError(result, rowNumber, "hostname", "business.cmdb.host.hostnameRequired")
	}
	if row.IP == "" {
		impexp.AppendImportError(result, rowNumber, "ip", "business.cmdb.host.ipRequired")
	}
	if row.OS == "" {
		impexp.AppendImportError(result, rowNumber, "os", "business.cmdb.host.osRequired")
	}
	validateHostImportScalarFields(&row, rowNumber, result)
	if row.IP != "" {
		if err := validateHostIP(row.IP); err != nil {
			impexp.AppendImportError(result, rowNumber, "ip", importErrParamInvalidKey)
		}
	}
	row.Labels = parseHostImportLabels(
		impexp.ReadCSVField(record, headerIndex, "labels"),
		rowNumber,
		result,
	)
	if err := validateHostLabels(row.Labels); err != nil {
		impexp.AppendImportError(result, rowNumber, "labels", importErrParamInvalidKey)
	}
	return row
}

func parseHostImportCapacity(record []string, headerIndex map[string]int, rowNumber int, result *impexp.ImportResult, row *hostImportRow) {
	sshPortRaw := strings.TrimSpace(impexp.ReadCSVField(record, headerIndex, "sshPort"))
	if sshPortRaw == "" {
		row.SSHPort = 22
	} else {
		parsedPort, parseErr := impexp.ParseCSVInt(sshPortRaw)
		row.SSHPort = parsedPort
		if parseErr != nil || validateHostSSHPort(parsedPort, false) != nil {
			impexp.AppendImportError(result, rowNumber, "sshPort", importErrParamInvalidKey)
		}
	}
	row.CPUCores = parseHostImportInt(
		impexp.ReadCSVField(record, headerIndex, "cpuCores"),
		rowNumber,
		"cpuCores",
		result,
	)
	if row.CPUCores < 0 {
		impexp.AppendImportError(result, rowNumber, "cpuCores", importErrParamInvalidKey)
	}
	row.MemoryGB = parseHostImportFloat(
		impexp.ReadCSVField(record, headerIndex, "memoryGb"),
		rowNumber,
		"memoryGb",
		result,
	)
	if !isFiniteNonNegative(row.MemoryGB) {
		impexp.AppendImportError(result, rowNumber, "memoryGb", importErrParamInvalidKey)
	}
	row.DiskGB = parseHostImportFloat(
		impexp.ReadCSVField(record, headerIndex, "diskGb"),
		rowNumber,
		"diskGb",
		result,
	)
	if !isFiniteNonNegative(row.DiskGB) {
		impexp.AppendImportError(result, rowNumber, "diskGb", importErrParamInvalidKey)
	}
}

func validateHostImportScalarFields(row *hostImportRow, rowNumber int, result *impexp.ImportResult) {
	if len(row.Hostname) > maxHostnameLength {
		impexp.AppendImportError(result, rowNumber, "hostname", importErrParamInvalidKey)
	}
	if len(row.OS) > maxOSLength {
		impexp.AppendImportError(result, rowNumber, "os", importErrParamInvalidKey)
	}
	if len(row.OSVersion) > maxOSVersionLength {
		impexp.AppendImportError(result, rowNumber, "osVersion", importErrParamInvalidKey)
	}
	if len(row.Owner) > maxOwnerLength {
		impexp.AppendImportError(result, rowNumber, "owner", importErrParamInvalidKey)
	}
	if len(row.Remark) > maxRemarkLength {
		impexp.AppendImportError(result, rowNumber, "remark", importErrParamInvalidKey)
	}
}

func applyHostImportScope(
	scopeCode string,
	rowNumber int,
	scopesByCode map[string]bizcap.BizScopeRef,
	row *hostImportRow,
	result *impexp.ImportResult,
) {
	if scopeCode == "" {
		return
	}
	scope, ok := scopesByCode[scopeCode]
	if !ok {
		impexp.AppendImportError(result, rowNumber, "businessScopeCode", "business.bizscope.notFound")
		return
	}
	row.BusinessScopeID = scope.ID
	row.BusinessScopeCode = scope.Code
	row.BusinessScopeName = scope.Name
}

func applyHostImportDept(
	deptID, rowNumber int,
	dataScope *common.DataScopeReq,
	row *hostImportRow,
	result *impexp.ImportResult,
) {
	if deptID < 0 {
		impexp.AppendImportError(result, rowNumber, "deptId", importMsgParamInvalid)
		return
	}
	validatedDeptID, err := validateHostDept(uint64(deptID), dataScope)
	if err != nil {
		impexp.AppendImportError(result, rowNumber, "deptId", "permission.denied")
		return
	}
	row.DeptID = validatedDeptID
}

func parseHostImportInt(raw string, rowNumber int, field string, result *impexp.ImportResult) int {
	value, err := impexp.ParseCSVInt(raw)
	if err != nil {
		impexp.AppendImportError(result, rowNumber, field, importMsgParamInvalid)
		return 0
	}
	return value
}

func parseHostImportFloat(raw string, rowNumber int, field string, result *impexp.ImportResult) float64 {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 0
	}
	value, err := strconv.ParseFloat(raw, 64)
	if err != nil {
		impexp.AppendImportError(result, rowNumber, field, importMsgParamInvalid)
		return 0
	}
	return value
}

func parseHostImportLabels(raw string, rowNumber int, result *impexp.ImportResult) []LabelEntry {
	labels := make([]LabelEntry, 0)
	for _, item := range strings.FieldsFunc(raw, func(r rune) bool {
		return r == ';' || r == ','
	}) {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		key, value, ok := strings.Cut(item, "=")
		if !ok {
			impexp.AppendImportError(result, rowNumber, "labels", importMsgParamInvalid)
			continue
		}
		labels = append(labels, LabelEntry{
			Key: strings.TrimSpace(key),
			Val: strings.TrimSpace(value),
		})
	}
	return labels
}

// parseHostImportRows turns the data records into host rows, flagging IPs that
// repeat inside the file or collide with a host outside the caller's DataScope,
// and attaching the existing visible host.
func parseHostImportRows(
	records [][]string,
	headerIndex map[string]int,
	result *impexp.ImportResult,
	existingByIP map[string]*Host,
	tenantIPs map[string]struct{},
	scopesByCode map[string]bizcap.BizScopeRef,
	dataScope *common.DataScopeReq,
) []hostImportRow {
	rows := make([]hostImportRow, 0, len(records)-1)
	seenIP := make(map[string]int, len(records)-1)
	impexp.ForEachDataRow(records, func(rowNumber int, record []string) {
		row := parseHostImportRow(record, headerIndex, rowNumber, result, scopesByCode, dataScope)
		if row.IP != "" {
			if firstRow, ok := seenIP[row.IP]; ok {
				impexp.AppendImportError(result, rowNumber, "ip", fmt.Sprintf("import.duplicate.row.%d", firstRow))
			} else {
				seenIP[row.IP] = rowNumber
			}
		}
		row.Existing = existingByIP[row.IP]
		if row.Existing == nil && row.IP != "" {
			if _, existsInOtherDept := tenantIPs[row.IP]; existsInOtherDept {
				impexp.AppendImportError(result, rowNumber, "ip", "permission.denied")
			}
		}
		rows = append(rows, row)
	})
	return rows
}

func (s *HostService) applyHostImportRows(result *impexp.ImportResult, rows []hostImportRow, createdBy string) error {
	return s.db.Transaction(func(tx *gorm.DB) error {
		for i := range rows {
			labelsJSON, err := json.Marshal(rows[i].Labels)
			if err != nil {
				return err
			}
			if rows[i].Existing != nil {
				if err := tx.Model(rows[i].Existing).Updates(buildHostImportUpdates(rows[i], labelsJSON, createdBy)).Error; err != nil {
					return err
				}
				result.Updated++
				continue
			}

			host := buildHostImportHost(rows[i], labelsJSON, createdBy, s.TenantOwnerID())
			if err := tx.Create(&host).Error; err != nil {
				return err
			}
			result.Created++
		}
		return nil
	})
}

func buildHostImportUpdates(row hostImportRow, labelsJSON []byte, createdBy string) map[string]interface{} {
	updates := map[string]interface{}{
		"hostname":            row.Hostname,
		"os":                  row.OS,
		"os_version":          row.OSVersion,
		"ssh_port":            row.SSHPort,
		"cpu_cores":           row.CPUCores,
		"memory_gb":           row.MemoryGB,
		"disk_gb":             row.DiskGB,
		"label_values":        datatypes.JSON(labelsJSON),
		"business_scope_id":   row.BusinessScopeID,
		"business_scope_code": row.BusinessScopeCode,
		"business_scope_name": row.BusinessScopeName,
		"dept_id":             row.DeptID,
		"owner":               row.Owner,
		"remark":              row.Remark,
		"state_version":       gorm.Expr(stateVersionIncrementExpr),
		"updated_by":          createdBy,
		"updated_at":          time.Now(),
	}
	if row.Status != "" {
		updates["status"] = row.Status
		updates["lifecycle_state"] = hostLifecycleFromStatus(row.Status)
		updates["connectivity_state"] = hostConnectivityFromStatus(row.Status)
	}
	return updates
}

func buildHostImportHost(row hostImportRow, labelsJSON []byte, createdBy string, tenantID uint64) Host {
	status := row.Status
	if status == "" {
		status = HostLifecyclePending
		if row.BusinessScopeID > 0 {
			status = HostLifecycleAssigned
		}
	}
	host := Host{
		TenantID:          tenantID,
		Hostname:          row.Hostname,
		IP:                row.IP,
		SSHPort:           row.SSHPort,
		OS:                row.OS,
		OSVersion:         row.OSVersion,
		CPUCores:          row.CPUCores,
		MemoryGB:          row.MemoryGB,
		DiskGB:            row.DiskGB,
		LabelValues:       datatypes.JSON(labelsJSON),
		BusinessScopeID:   row.BusinessScopeID,
		BusinessScopeCode: row.BusinessScopeCode,
		BusinessScopeName: row.BusinessScopeName,
		DeptID:            row.DeptID,
		Owner:             row.Owner,
		Status:            status,
		LifecycleState:    hostLifecycleFromStatus(status),
		ConnectivityState: hostConnectivityFromStatus(status),
		Remark:            row.Remark,
		SourceType:        HostSourceImport,
		StateVersion:      1,
		CreatedBy:         createdBy,
		UpdatedBy:         createdBy,
	}
	if host.SSHPort == 0 {
		host.SSHPort = 22
	}
	return host
}

func hostLifecycleFromStatus(status string) string {
	switch strings.TrimSpace(status) {
	case HostLifecycleAssigned, hostStatusOnline, hostStatusOffline:
		return HostLifecycleAssigned
	case HostLifecycleMaintenance:
		return HostLifecycleMaintenance
	case HostLifecycleRetired:
		return HostLifecycleRetired
	default:
		return HostLifecyclePending
	}
}

func hostConnectivityFromStatus(status string) string {
	switch strings.TrimSpace(status) {
	case hostStatusOnline:
		return HostConnectivityReachable
	case hostStatusOffline:
		return HostConnectivityUnreachable
	default:
		return HostConnectivityUnknown
	}
}
