package observability

import (
	"strings"
	"testing"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/bizscope"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"
	"github.com/gin-gonic/gin"
)

func TestCreateTargetAllowsManualTargetWhenBizScopeIntegrationDisabled(t *testing.T) {
	gin.SetMode(gin.TestMode)
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&MonitoringTarget{}, &bizscope.BizScope{}, &host.Host{}); err != nil {
		t.Fatal(err)
	}
	module := newObservabilityTestModule(db)
	module.SetIntegrationEnabledChecker(func(id string) bool {
		return id != "observability.bizscope.filter" && id != "observability.cmdb.host_target"
	})
	ctx, recorder := newTargetRequest(t, CreateTargetRequest{TargetName: "manual-target", Endpoint: "http://10.0.0.9:9100"})
	module.CreateTarget(ctx)
	if code := responseCode(t, recorder); code != 200 {
		t.Fatalf("manual target must work without bizscope integration: code=%d body=%s", code, recorder.Body.String())
	}

	// Host binding stays blocked when the CMDB host-target integration is off.
	hostCtx, hostRecorder := newTargetRequest(t, CreateTargetRequest{HostID: 1})
	module.CreateTarget(hostCtx)
	if code := responseCode(t, hostRecorder); code != 403 || !strings.Contains(hostRecorder.Body.String(), "integration_disabled") {
		t.Fatalf("host target must fail closed when integration disabled: code=%d body=%s", code, hostRecorder.Body.String())
	}
}
