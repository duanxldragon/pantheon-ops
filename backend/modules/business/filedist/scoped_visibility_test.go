package filedist

import (
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
)

// TestFileDistScopedVisibility proves the restricted-role contract end to end
// on the storage and distribution services: self sees only owned rows, dept
// sees only its department, all/admin sees everything.
func TestFileDistScopedVisibility(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&FileStorage{}, &FileRecord{}, &DistributionTask{}, &DistributionTarget{}); err != nil {
		t.Fatal(err)
	}
	storage := FileStorage{Name: "scope-visibility", Type: "local", BasePath: t.TempDir(), Status: "active"}
	if err := db.Create(&storage).Error; err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	files := []FileRecord{
		{StorageID: storage.ID, Name: "self.txt", Path: "self.txt", Size: 1, UploadedBy: "u7", OwnerID: 7, DeptID: 3, UploadedAt: now},
		{StorageID: storage.ID, Name: "dept.txt", Path: "dept.txt", Size: 1, UploadedBy: "u8", OwnerID: 8, DeptID: 3, UploadedAt: now},
		{StorageID: storage.ID, Name: "other.txt", Path: "other.txt", Size: 1, UploadedBy: "u9", OwnerID: 9, DeptID: 4, UploadedAt: now},
	}
	tasks := []DistributionTask{
		{Name: "self-task", FileID: 0, Status: statusPending, OwnerID: 7, DeptID: 3},
		{Name: "dept-task", FileID: 0, Status: statusPending, OwnerID: 8, DeptID: 3},
		{Name: "other-task", FileID: 0, Status: statusPending, OwnerID: 9, DeptID: 4},
	}
	for i := range files {
		if err := db.Create(&files[i]).Error; err != nil {
			t.Fatal(err)
		}
	}
	for i := range tasks {
		if err := db.Create(&tasks[i]).Error; err != nil {
			t.Fatal(err)
		}
	}

	storageSvc := NewStorageService(db)
	distributionSvc := NewDistributionService(db, storageSvc, NewTransferEngine(db, storageSvc, 1))
	self := &common.DataScopeReq{UserID: 7, DeptID: 3, Mode: common.DataScopeModeSelf}
	dept := &common.DataScopeReq{UserID: 7, DeptID: 3, Mode: common.DataScopeModeDept}
	all := &common.DataScopeReq{UserID: 7, Mode: common.DataScopeModeAll}

	fileCount := func(scope *common.DataScopeReq) int64 {
		t.Helper()
		response, err := storageSvc.ListFiles(FileRecordListQuery{Page: 1, PageSize: 50}, scope)
		if err != nil {
			t.Fatalf("list files: %v", err)
		}
		return response.Total
	}
	if got := fileCount(self); got != 1 {
		t.Fatalf("self file count = %d, want 1", got)
	}
	if got := fileCount(dept); got != 2 {
		t.Fatalf("dept file count = %d, want 2", got)
	}
	if got := fileCount(all); got != 3 {
		t.Fatalf("all file count = %d, want 3", got)
	}
	// A self user cannot read another owner's file by id.
	if _, err := storageSvc.GetFileByID(files[1].ID, self); err == nil {
		t.Fatal("self scope read a file owned by another user")
	}
	if _, err := storageSvc.GetFilePath(files[2].ID, dept); err == nil {
		t.Fatal("dept scope read a file from another department")
	}
	if _, err := storageSvc.GetFileByID(files[1].ID, dept); err != nil {
		t.Fatalf("dept scope must read its own department file: %v", err)
	}

	taskCount := func(scope *common.DataScopeReq) int64 {
		t.Helper()
		response, err := distributionSvc.ListTasks(TaskListQuery{Page: 1, PageSize: 50}, scope)
		if err != nil {
			t.Fatalf("list tasks: %v", err)
		}
		return response.Total
	}
	if got := taskCount(self); got != 1 {
		t.Fatalf("self task count = %d, want 1", got)
	}
	if got := taskCount(dept); got != 2 {
		t.Fatalf("dept task count = %d, want 2", got)
	}
	if got := taskCount(all); got != 3 {
		t.Fatalf("all task count = %d, want 3", got)
	}
	if _, err := distributionSvc.GetTaskByID(tasks[1].ID, self); err == nil {
		t.Fatal("self scope read another user's task")
	}
	if _, err := distributionSvc.GetTaskTargets(tasks[2].ID, dept); err == nil {
		t.Fatal("dept scope read targets of another department's task")
	}
	if _, err := distributionSvc.GetTaskByID(tasks[1].ID, dept); err != nil {
		t.Fatalf("dept scope must read its own department task: %v", err)
	}

	// Mutations from a restricted scope must not reach another owner's rows.
	if err := distributionSvc.CancelTask(tasks[2].ID, dept); err == nil {
		t.Fatal("dept scope cancelled another department's task")
	}
	if err := storageSvc.DeleteFile(files[2].ID, dept); err == nil {
		t.Fatal("dept scope deleted another department's file")
	}
	var persisted DistributionTask
	if err := db.First(&persisted, tasks[2].ID).Error; err != nil || persisted.Status != statusPending {
		t.Fatalf("rejected cancel changed the task: %+v %v", persisted, err)
	}
}

func TestFileDistScopeGateAdmitsDeptAndSelf(t *testing.T) {
	cases := []*common.DataScopeReq{
		{UserID: 7, Mode: common.DataScopeModeSelf},
		{UserID: 7, DeptID: 3, Mode: common.DataScopeModeDept},
	}
	for _, scope := range cases {
		if mode, ok := resolveFileDistScope(scope); !ok || mode == fileDistScopeAll {
			t.Fatalf("restricted scope rejected: %+v", scope)
		}
	}
	denied := []*common.DataScopeReq{
		nil,
		{},
		{Mode: common.DataScopeModeSelf},
		{Mode: common.DataScopeModeDept},
		{DeptID: 3, Mode: common.DataScopeModeDeptAndChildren},
		{DeptIDs: []uint64{3}, Mode: common.DataScopeModeCustom},
		{Mode: "tenant"},
	}
	for _, scope := range denied {
		if _, ok := resolveFileDistScope(scope); ok {
			t.Fatalf("unsupported scope admitted: %+v", scope)
		}
	}
}
