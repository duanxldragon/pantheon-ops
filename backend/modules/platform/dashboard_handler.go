package platform

import (
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
)

type DashboardHandler struct {
	service *DashboardService
}

func NewDashboardHandler(service *DashboardService) *DashboardHandler {
	return &DashboardHandler{service: service}
}

func (h *DashboardHandler) GetSummary(c *gin.Context) {
	if _, ok := c.Get("userId"); !ok {
		common.Fail(c, common.CodeUnauthorized, "token.invalid")
		return
	}

	tenantCtx := tenant.FromGin(c)
	roleKeys := common.GetRoleKeys(c)
	isAdmin := false
	for _, rk := range roleKeys {
		if rk == "admin" || rk == tenant.TenantRoleAdminKey {
			isAdmin = true
			break
		}
	}
	summary, err := h.service.WithTenantContext(tenantCtx).GetSummaryForCaller(c.Request.Context(), contracts.DashboardSectionRequest{
		TenantCtx: tenantCtx,
		UserID:    common.GetUserID(c),
		RoleKeys:  roleKeys,
		IsAdmin:   isAdmin,
	})
	if err != nil {
		common.FailWithError(c, common.CodeError, err, "dashboard.summary.error")
		return
	}
	common.Success(c, summary)
}
