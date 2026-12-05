package install

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"github.com/gin-gonic/gin"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/kubernetes/fake"
)

func TestInstallRegisterRoutesAndAsyncExecutor(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&Install{}); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	clientset := fake.NewSimpleClientset()
	svc := NewInstallService(db, nil)
	svc.clientsetFactory = func(_ context.Context, _ *tenant.Context, _ uint64, _ *common.DataScopeReq) (kubernetes.Interface, error) {
		return clientset, nil
	}

	router := gin.New()
	router.Use(func(c *gin.Context) {
		tenant.SetGin(c, &tenant.Context{TenantID: 7, Mode: tenant.ModeMulti, ResolvedBy: tenant.ResolvedByHeader})
		c.Next()
	})
	svc.RegisterRoutes(router.Group("/api/v1/business/k8s"))

	manifest := `apiVersion: v1
kind: ConfigMap
metadata:
  name: addon-settings
  namespace: addons
data:
  enabled: "true"
`
	body, _ := json.Marshal(CreateInstallRequest{
		ClusterID:    1,
		ClusterCode:  "prod-01",
		HostIP:       "10.0.1.10",
		InstallType:  "addon",
		Component:    "metrics-server",
		Namespace:    "addons",
		Version:      "0.7.0",
		ManifestYAML: manifest,
		Execute:      true,
	})
	rec := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/business/k8s/installs", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("create install HTTP %d: %s", rec.Code, rec.Body.String())
	}
	var createEnv struct {
		Code int     `json:"code"`
		Data Install `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &createEnv); err != nil {
		t.Fatalf("decode create response: %v", err)
	}
	svc.Wait()

	// Verify real K8s artifacts were created.
	if _, err := clientset.CoreV1().Namespaces().Get(context.Background(), "addons", metav1.GetOptions{}); err != nil {
		t.Fatalf("namespace addons not created: %v", err)
	}
	if _, err := clientset.CoreV1().ConfigMaps("addons").Get(context.Background(), "addon-settings", metav1.GetOptions{}); err != nil {
		t.Fatalf("manifest configmap not created: %v", err)
	}
	if _, err := clientset.CoreV1().ConfigMaps("addons").Get(context.Background(), "pantheon-install-prod-01-metrics-server", metav1.GetOptions{}); err != nil {
		t.Fatalf("bootstrap configmap not created: %v", err)
	}

	// Verify logs endpoint reports succeeded + progress 100 + steps.
	logsRec := httptest.NewRecorder()
	logsReq := httptest.NewRequest(http.MethodGet, "/api/v1/business/k8s/installs/"+strconv.FormatUint(createEnv.Data.ID, 10)+"/logs", nil)
	router.ServeHTTP(logsRec, logsReq)
	if logsRec.Code != http.StatusOK || !strings.Contains(logsRec.Body.String(), `"status":"succeeded"`) || !strings.Contains(logsRec.Body.String(), `"progress":100`) {
		t.Fatalf("unexpected logs response: HTTP %d %s", logsRec.Code, logsRec.Body.String())
	}
}
