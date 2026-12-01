import { describe, expect, it } from 'vitest';
import {
  buildTaskSecretFieldMap,
  buildTaskSecretSubmission,
} from '../../../../src/modules/business/deploy/task/deployTaskSecretParams';

describe('deploy task secret parameters', () => {
  it('collects fixed-template and secret-prefixed fields', () => {
    expect(buildTaskSecretFieldMap({ rootPassword: '' }, 'mysql_systemd')).toEqual({ rootPassword: 'rootPassword' });
    expect(buildTaskSecretFieldMap({ 'secret.apiToken': '' }, 'mysql_systemd')).toEqual({
      rootPassword: 'rootPassword',
      'secret.apiToken': 'apiToken',
    });
  });

  it('sends entered passwords as write-only params with a sentinel', () => {
    const result = buildTaskSecretSubmission(
      { rootPassword: 'new-password' },
      { rootPassword: 'rootPassword' },
      null,
    );
    expect(result.secretParams).toEqual({ rootPassword: 'new-password' });
    expect(result.templateParams).toEqual({ rootPassword: '{{secret.rootPassword}}' });
  });

  it('keeps an existing password when the edit form is left blank', () => {
    const result = buildTaskSecretSubmission(
      { rootPassword: '' },
      { rootPassword: 'rootPassword' },
      { templateParams: { rootPassword: '{{secret.rootPassword}}' }, secretPresence: [{ key: 'rootPassword', present: true }] },
    );
    expect(result.secretParams).toEqual({});
    expect(result.templateParams).toEqual({ rootPassword: '{{secret.rootPassword}}' });
  });

  it('migrates legacy plaintext without echoing it into template params', () => {
    const result = buildTaskSecretSubmission(
      { rootPassword: '' },
      { rootPassword: 'rootPassword' },
      { templateParams: { rootPassword: 'legacy-password' } },
    );
    expect(result.secretParams).toEqual({ rootPassword: 'legacy-password' });
    expect(result.templateParams).toEqual({ rootPassword: '{{secret.rootPassword}}' });
  });
});
