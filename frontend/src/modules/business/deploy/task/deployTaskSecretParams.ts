import {
  deploySecretSentinel,
  getDeployTemplateSecretParamKeys,
  isDeploySecretSentinel,
} from '../catalog';
import type { DeployTaskRow } from '../api';

// Secret-field mapping and submission live outside the list component so the
// page file only exports React components (react-refresh contract) and the
// helpers stay unit-testable.

export function buildTaskSecretFieldMap(
  schema: Record<string, unknown>,
  templateCode?: string | null,
) {
  const result: Record<string, string> = {};
  getDeployTemplateSecretParamKeys(templateCode).forEach((key) => { result[key] = key; });
  Object.keys(schema || {}).forEach((key) => {
    if (key.startsWith('secret.') && key.length > 'secret.'.length) {
      result[key] = key.slice('secret.'.length);
    }
  });
  return result;
}

export function buildTaskSecretSubmission(
  params: Record<string, string> | undefined,
  secretFieldMap: Record<string, string>,
  editingTask: Pick<DeployTaskRow, 'templateParams' | 'secretPresence'> | null,
) {
  const secretParams: Record<string, string> = {};
  const templateParams: Record<string, string> = {};
  const existingSecretKeys = new Set(
    (editingTask?.secretPresence || []).filter((item) => item.present).map((item) => item.key),
  );
  Object.entries(secretFieldMap).forEach(([fieldKey, secretKey]) => {
    const entered = typeof params?.[fieldKey] === 'string' ? params[fieldKey].trim() : '';
    if (entered) {
      secretParams[secretKey] = entered;
      if (!fieldKey.startsWith('secret.')) {
        templateParams[fieldKey] = deploySecretSentinel(secretKey);
      }
      return;
    }
    if (fieldKey.startsWith('secret.')) {
      return;
    }
    const persistedValue = editingTask?.templateParams?.[fieldKey];
    const persistedText = typeof persistedValue === 'string' ? persistedValue.trim() : '';
    if (persistedText && !isDeploySecretSentinel(persistedText)) {
      secretParams[secretKey] = persistedText;
    }
    if (existingSecretKeys.has(secretKey) || persistedText) {
      templateParams[fieldKey] = deploySecretSentinel(secretKey);
    }
  });
  return { secretParams, templateParams };
}
