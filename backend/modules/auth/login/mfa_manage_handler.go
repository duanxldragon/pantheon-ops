package login

import (
	"strings"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/gin-gonic/gin"
)

type mfaCodeReq struct {
	Code string `json:"code" binding:"required"`
}

type mfaDisableReq struct {
	Password string `json:"password" binding:"required"`
	Code     string `json:"code" binding:"required"`
}

type mfaPasswordReq struct {
	Password string `json:"password" binding:"required"`
}

// GetMFAStatus returns the authenticated caller's TOTP enrollment and recovery-code count.
func (h *AuthHandler) GetMFAStatus(c *gin.Context) {
	status, err := h.service.GetMFAStatus(c.Request.Context(), common.GetUserID(c))
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "auth.mfa.status.error")
		return
	}
	common.Success(c, status)
}

// BeginSelfMFASetup creates a pending TOTP secret for self-service enrollment.
func (h *AuthHandler) BeginSelfMFASetup(c *gin.Context) {
	common.SetAuditMetadata(c, "auth.mfa.setup.title", common.BusinessUpdate)
	resp, err := h.service.BeginSelfMFASetup(c.Request.Context(), common.GetUserID(c), c.GetString("username"))
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "auth.mfa.setup.error")
		return
	}
	common.Success(c, resp)
}

// ConfirmSelfMFAEnable verifies the TOTP code and enables MFA with recovery codes.
func (h *AuthHandler) ConfirmSelfMFAEnable(c *gin.Context) {
	common.SetAuditMetadata(c, "auth.mfa.enable.title", common.BusinessUpdate)
	var req mfaCodeReq
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	resp, err := h.service.ConfirmSelfMFAEnable(c.Request.Context(), common.GetUserID(c), strings.TrimSpace(req.Code))
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "auth.mfa.enable.error")
		return
	}
	common.Success(c, resp)
}

// DisableSelfMFA disables the caller's TOTP factor after verifying password and TOTP/recovery code.
func (h *AuthHandler) DisableSelfMFA(c *gin.Context) {
	common.SetAuditMetadata(c, "auth.mfa.disable.title", common.BusinessUpdate)
	var req mfaDisableReq
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	if err := h.service.DisableSelfMFA(c.Request.Context(), common.GetUserID(c), req.Password, strings.TrimSpace(req.Code)); err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "auth.mfa.disable.error")
		return
	}
	common.Success(c, gin.H{"enabled": false})
}

// RegenerateMFARecoveryCodes issues a fresh set of one-time recovery codes after verifying password.
func (h *AuthHandler) RegenerateMFARecoveryCodes(c *gin.Context) {
	common.SetAuditMetadata(c, "auth.mfa.recovery.regenerate.title", common.BusinessUpdate)
	var req mfaPasswordReq
	if err := c.ShouldBindJSON(&req); err != nil {
		common.Fail(c, common.CodeParamInvalid, msgParamInvalid)
		return
	}
	codes, err := h.service.RegenerateMFARecoveryCodes(c.Request.Context(), common.GetUserID(c), req.Password)
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "auth.mfa.recovery.error")
		return
	}
	common.Success(c, gin.H{"recoveryCodes": codes})
}

// RevokeOtherSessions revokes all active sessions owned by the caller except the current session.
func (h *AuthHandler) RevokeOtherSessions(c *gin.Context) {
	common.SetAuditMetadata(c, "auth.session.revoke_others.title", common.BusinessForce)
	revokedCount, err := h.service.RevokeOtherOwnedSessions(common.GetUserID(c), c.GetString("sessionId"))
	if err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "auth.session.revoke_self.error")
		return
	}
	common.Success(c, gin.H{"revokedCount": revokedCount})
}

// AdminResetUserMFA clears a target user's MFA factor and recovery codes (requires secondary verification).
func (h *AuthHandler) AdminResetUserMFA(c *gin.Context) {
	common.SetAuditMetadata(c, "auth.mfa.admin_reset.title", common.BusinessUpdate)
	targetUserID, ok := common.ParseUintParam(c, "id")
	if !ok {
		return
	}
	if err := h.service.AdminResetUserMFA(c.Request.Context(), targetUserID); err != nil {
		common.FailWithError(c, common.CodeForError(err), err, "auth.mfa.reset.error")
		return
	}
	common.Success(c, gin.H{"mfaReset": true})
}
