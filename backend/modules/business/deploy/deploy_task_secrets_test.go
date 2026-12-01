package deploy

import (
	"strings"
	"testing"
)

func TestFixedTemplateSecretParamsEncryptedAndPreserved(t *testing.T) {
	db, svc, initial, hostID := previewFixture(t, false)
	pkg, err := svc.CreatePackage(CreatePackageRequest{
		Name:          "mysql-secret-pkg",
		Version:       "8.0.0",
		ExecutionMode: ExecutionModeFixed,
		TemplateCode:  TemplateCodeMySQLSystemd,
		Status:        PackageStatusEnabled,
	}, "1")
	if err != nil {
		t.Fatalf("create fixed package: %v", err)
	}
	task, err := svc.CreateTask(CreateTaskRequest{
		Name:            "fixed-secret-task",
		PackageID:       pkg.ID,
		BusinessScopeID: initial.BusinessScopeID,
		TargetType:      TargetTypeHost,
		TargetIDs:       []uint64{hostID},
		ExecutorType:    ExecutorTypeManual,
		TemplateParams: map[string]any{
			"installRoot":       "/data/mysql",
			"dataRoot":          "/data/mysql/data",
			"serviceName":       "mysqld",
			"port":              "3306",
			"rootPassword":      "fixed-root-pass",
			"secret.extraValue": "keep-me",
		},
	}, "1", nil)
	if err != nil {
		t.Fatalf("create fixed task: %v", err)
	}

	var stored DeployTask
	if err := db.First(&stored, task.ID).Error; err != nil {
		t.Fatalf("load stored task: %v", err)
	}
	if strings.Contains(string(stored.TemplateParams), "fixed-root-pass") ||
		strings.Contains(string(stored.ExecutionSnapshot), "fixed-root-pass") ||
		strings.Contains(string(stored.TemplateParams), "keep-me") {
		t.Fatal("plaintext secret persisted in task model or snapshot")
	}
	if decodeJSONMap(stored.TemplateParams)["rootPassword"] != deploySecretSentinel("rootPassword") {
		t.Fatalf("fixed password was not replaced by a sentinel: %s", string(stored.TemplateParams))
	}
	material, complete, err := svc.loadDeployTaskSecretMaterial(task.ID)
	if err != nil || !complete || material["rootPassword"] != "fixed-root-pass" || material["extraValue"] != "keep-me" {
		t.Fatalf("stored secrets: %v complete=%v material=%v", err, complete, material)
	}

	legacyParams := map[string]any{
		"installRoot":  "/data/mysql",
		"dataRoot":     "/data/mysql/data",
		"serviceName":  "mysqld",
		"port":         "3306",
		"rootPassword": "fixed-root-pass-two",
	}
	if _, err := svc.UpdateTask(task.ID, UpdateTaskRequest{TemplateParams: &legacyParams}, "1", nil); err != nil {
		t.Fatalf("update with legacy plaintext: %v", err)
	}
	material, complete, err = svc.loadDeployTaskSecretMaterial(task.ID)
	if err != nil || !complete || material["rootPassword"] != "fixed-root-pass-two" || material["extraValue"] != "keep-me" {
		t.Fatalf("update migration lost secrets: %v complete=%v material=%v", err, complete, material)
	}
	var migrated DeployTask
	if err := db.First(&migrated, task.ID).Error; err != nil {
		t.Fatalf("reload migrated task: %v", err)
	}
	if strings.Contains(string(migrated.TemplateParams), "fixed-root-pass-two") || strings.Contains(string(migrated.ExecutionSnapshot), "fixed-root-pass-two") {
		t.Fatal("legacy update plaintext persisted")
	}

	name := "fixed-secret-task-renamed"
	if _, err := svc.UpdateTask(task.ID, UpdateTaskRequest{Name: &name}, "1", nil); err != nil {
		t.Fatalf("rename task: %v", err)
	}
	material, complete, err = svc.loadDeployTaskSecretMaterial(task.ID)
	if err != nil || !complete || material["rootPassword"] != "fixed-root-pass-two" || material["extraValue"] != "keep-me" {
		t.Fatalf("rename changed secrets: %v complete=%v material=%v", err, complete, material)
	}

	newSecrets := map[string]string{"rootPassword": "fixed-root-replaced"}
	if _, err := svc.UpdateTask(task.ID, UpdateTaskRequest{SecretParams: &newSecrets}, "1", nil); err != nil {
		t.Fatalf("replace fixed secret: %v", err)
	}
	material, complete, err = svc.loadDeployTaskSecretMaterial(task.ID)
	if err != nil || !complete || material["rootPassword"] != "fixed-root-replaced" || material["extraValue"] != "keep-me" {
		t.Fatalf("partial replace lost secrets: %v complete=%v material=%v", err, complete, material)
	}
	var updated DeployTask
	if err := db.First(&updated, task.ID).Error; err != nil {
		t.Fatalf("reload updated task: %v", err)
	}
	if strings.Contains(string(updated.ExecutionSnapshot), "fixed-root-replaced") || strings.Contains(string(updated.TemplateParams), "fixed-root-replaced") {
		t.Fatal("replacement secret leaked into task model or snapshot")
	}
}
