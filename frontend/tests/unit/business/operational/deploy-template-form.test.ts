import { describe, expect, it } from 'vitest';
import {
  buildTemplateStepConfig,
  extractPlatformScripts,
  serializePlatformScripts,
  serializeTemplateVariableEntries,
  toTemplateVariableEntries,
} from '../../../../src/modules/business/deploy/template/deployTemplateListForm';

describe('deploy template structured editor serialization', () => {
  it('round-trips key-value variable entries to backend parameterSchema object', () => {
    const entries = toTemplateVariableEntries({ port: 8080, env: 'prod' });
    expect(entries).toEqual([
      { key: 'port', value: '8080' },
      { key: 'env', value: 'prod' },
    ]);

    const serialized = serializeTemplateVariableEntries([
      ...entries,
      { key: '   ', value: 'ignored' },
      { key: ' releaseTag ', value: ' v1.2.3 ' },
    ]);
    expect(serialized).toEqual({
      port: '8080',
      env: 'prod',
      releaseTag: 'v1.2.3',
    });
  });

  it('extracts and serializes multi-platform scripts without manual JSON escaping', () => {
    const extracted = extractPlatformScripts({
      ubuntu: 'apt-get update\napt-get install -y nginx',
      redhat: 'dnf install -y nginx',
      _invalid: 'should-be-dropped',
    });
    expect(extracted).toEqual({
      ubuntu: 'apt-get update\napt-get install -y nginx',
      redhat: 'dnf install -y nginx',
    });

    const serialized = serializePlatformScripts({
      ...extracted,
      debian: '   ',
    });
    expect(serialized).toEqual({
      ubuntu: 'apt-get update\napt-get install -y nginx',
      redhat: 'dnf install -y nginx',
    });

    const stepConfig = buildTemplateStepConfig(
      {
        stepType: 'script',
        scriptContent: 'echo "hello"\nexit 0',
        platformScripts: {
          linux: 'echo "linux"\nsystemctl status app',
          ubuntu: '',
        },
      },
      'script',
    );
    expect(stepConfig).toEqual({
      script: 'echo "hello"\nexit 0',
      platformScripts: {
        linux: 'echo "linux"\nsystemctl status app',
      },
    });
  });
});
