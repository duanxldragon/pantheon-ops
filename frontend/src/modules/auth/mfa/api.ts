import { apiRequest } from '../../../api/request';
import type { LoginResp } from '../login/api';

export interface MFAVerifyPayload {
  challengeId: string;
  code: string;
  tenantId?: number;
}

export interface MFAStatusResp {
  enabled: boolean;
  verifiedAt?: string;
  recoveryCodesRemaining: number;
}

export interface MFASelfSetupResp {
  secret: string;
  otpauthUrl: string;
}

export interface MFAEnablePayload {
  code: string;
}

export interface MFAEnableResp {
  enabled: boolean;
  recoveryCodes: string[];
}

export interface MFADisablePayload {
  code: string;
}

export interface MFARecoveryCodesResp {
  recoveryCodes: string[];
}

export function verifyMFA(data: MFAVerifyPayload) {
  return apiRequest<LoginResp>({
    url: '/auth/mfa/verify',
    method: 'post',
    data,
    skipErrorMessage: true,
  });
}

export function getMFAStatus() {
  return apiRequest<MFAStatusResp>({
    url: '/auth/mfa/status',
    method: 'get',
    skipErrorMessage: true,
  });
}

export function setupMFA() {
  return apiRequest<MFASelfSetupResp>({
    url: '/auth/mfa/setup',
    method: 'post',
  });
}

export function enableMFA(data: MFAEnablePayload) {
  return apiRequest<MFAEnableResp>({
    url: '/auth/mfa/enable',
    method: 'post',
    data,
  });
}

export function disableMFA(data: MFADisablePayload) {
  return apiRequest<{ enabled?: boolean; disabled?: boolean }>({
    url: '/auth/mfa/disable',
    method: 'post',
    data,
  });
}

export function regenerateMFARecoveryCodes() {
  return apiRequest<MFARecoveryCodesResp>({
    url: '/auth/mfa/recovery-codes/regenerate',
    method: 'post',
  });
}
