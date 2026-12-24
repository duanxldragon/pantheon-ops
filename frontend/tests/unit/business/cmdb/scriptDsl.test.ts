import { describe, expect, it } from 'vitest';
import {
  SCRIPT_MAX_CHECKS,
  SCRIPT_MAX_PARAMETERS,
  buildDefaultScriptParams,
  collectScriptRunParams,
  extractScriptPlaceholders,
  normalizeScriptRow,
  scriptKindTone,
  scriptStatusTone,
  scriptTimeoutRange,
  validateScriptParamValues,
  validateScriptPayload,
  type ScriptParameterDef,
  type ScriptPayload,
} from '../../../../src/modules/business/cmdb/script/scriptDsl';

function commandPayload(overrides: Partial<ScriptPayload> = {}): ScriptPayload {
  return {
    key: 'disk-usage',
    name: 'Disk usage',
    description: 'check disk',
    kind: 'command',
    body: 'df -h -- {{path}}',
    parameters: [
      {
        key: 'path',
        type: 'string',
        required: true,
        default: '/',
        pattern: '^/[A-Za-z0-9._/-]*$',
        maxLength: 120,
      },
    ],
    checks: [],
    timeoutSeconds: 15,
    status: 'active',
    ...overrides,
  };
}

function inspectionPayload(overrides: Partial<ScriptPayload> = {}): ScriptPayload {
  return {
    key: 'readiness',
    name: 'Linux readiness',
    description: '',
    kind: 'inspection',
    body: '',
    parameters: [],
    checks: [
      { id: 'kernel', command: 'uname -s', expectExitCode: 0 },
      { id: 'root', command: 'test -r /', expectExitCode: 0, warnOnly: true },
    ],
    timeoutSeconds: 10,
    status: 'active',
    ...overrides,
  };
}

describe('CMDB script DSL', () => {
  it('extracts unique placeholders and rejects stray braces', () => {
    expect(extractScriptPlaceholders('echo {{a}} {{ b }} {{a}}')).toEqual({
      keys: ['a', 'b'],
      valid: true,
    });
    expect(extractScriptPlaceholders('echo {{a}} {{')).toEqual({ keys: [], valid: false });
    expect(extractScriptPlaceholders('echo a }}')).toEqual({ keys: [], valid: false });
    expect(extractScriptPlaceholders('echo plain')).toEqual({ keys: [], valid: true });
  });

  it('normalizes API rows and timeout ranges', () => {
    const row = normalizeScriptRow({
      id: 5,
      key: 'uptime',
      name: 'Uptime',
      kind: 'inspection',
      timeoutSeconds: 0,
      parameters: [{ key: 'p', type: 'number', min: 1, max: 3 }],
      checks: [{ id: 'a', command: 'true' }],
      builtin: 1 as unknown as boolean,
    });
    expect(row.kind).toBe('inspection');
    expect(row.timeoutSeconds).toBe(15);
    expect(row.parameters[0]).toMatchObject({ key: 'p', type: 'number', min: 1, max: 3 });
    expect(row.checks[0].expectExitCode).toBeUndefined();
    expect(row.builtin).toBe(true);
    expect(scriptTimeoutRange('command')).toEqual({ min: 1, max: 60, fallback: 30 });
    expect(scriptTimeoutRange('inspection')).toEqual({ min: 1, max: 30, fallback: 15 });
    expect(scriptKindTone('command')).toBe('arcoblue');
    expect(scriptKindTone('inspection')).toBe('purple');
    expect(scriptStatusTone('active')).toBe('success');
    expect(scriptStatusTone('disabled')).toBe('neutral');
  });

  it('accepts valid command and inspection definitions', () => {
    expect(validateScriptPayload(commandPayload())).toBeNull();
    expect(validateScriptPayload(inspectionPayload())).toBeNull();
    expect(validateScriptPayload(commandPayload({ body: 'uptime', parameters: [] }))).toBeNull();
  });

  it('rejects invalid definitions with stable error keys', () => {
    const cases: Array<[string, ScriptPayload, string | null]> = [
      ['empty key', commandPayload({ key: ' ' }), 'business.cmdb.script.keyRequired'],
      ['bad key', commandPayload({ key: 'Bad Key' }), 'business.cmdb.script.keyInvalid'],
      ['empty name', commandPayload({ name: '  ' }), 'business.cmdb.script.nameRequired'],
      ['long name', commandPayload({ name: 'a'.repeat(101) }), 'business.cmdb.script.nameTooLong'],
      [
        'long description',
        commandPayload({ description: 'a'.repeat(501) }),
        'business.cmdb.script.descriptionTooLong',
      ],
      [
        'bad kind',
        commandPayload({ kind: 'other' as never }),
        'business.cmdb.script.kindInvalid',
      ],
      [
        'bad status',
        commandPayload({ status: 'paused' as never }),
        'business.cmdb.script.statusInvalid',
      ],
      ['timeout high', commandPayload({ timeoutSeconds: 61 }), 'business.cmdb.script.timeoutInvalid'],
      ['timeout low', commandPayload({ timeoutSeconds: 0 }), 'business.cmdb.script.timeoutInvalid'],
      ['empty body', commandPayload({ body: '  ', parameters: [] }), 'business.cmdb.script.bodyRequired'],
      [
        'body too long',
        commandPayload({ body: 'a'.repeat(8193), parameters: [] }),
        'business.cmdb.script.bodyTooLong',
      ],
      [
        'undeclared placeholder',
        commandPayload({ body: 'echo {{missing}}' }),
        'business.cmdb.script.bodyInvalid',
      ],
      [
        'optional placeholder without default',
        commandPayload({
          body: 'echo {{path}}',
          parameters: [{ key: 'path', type: 'string', required: false }],
        }),
        'business.cmdb.script.bodyInvalid',
      ],
      [
        'optional placeholder with default',
        commandPayload({
          body: 'echo {{path}}',
          parameters: [{ key: 'path', type: 'string', required: false, default: '/' }],
        }),
        null,
      ],
      [
        'malformed placeholder',
        commandPayload({ body: 'echo {{path}} {{' }),
        'business.cmdb.script.bodyInvalid',
      ],
      [
        'bad parameter key',
        commandPayload({ parameters: [{ key: '1bad', type: 'string' }] }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'duplicate parameter',
        commandPayload({
          body: 'echo {{a}}',
          parameters: [
            { key: 'a', type: 'string' },
            { key: 'a', type: 'string' },
          ],
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'enum without options',
        commandPayload({
          body: 'echo {{mode}}',
          parameters: [{ key: 'mode', type: 'enum' }],
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'invalid pattern',
        commandPayload({
          parameters: [{ key: 'path', type: 'string', pattern: '[' }],
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'min greater than max',
        commandPayload({
          body: 'echo {{n}}',
          parameters: [{ key: 'n', type: 'number', min: 5, max: 1 }],
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'enum option exceeds maxLength',
        commandPayload({
          body: 'echo {{mode}}',
          parameters: [
            { key: 'mode', type: 'enum', options: ['toolong'], maxLength: 3 },
          ],
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'invalid number default',
        commandPayload({
          body: 'echo {{n}}',
          parameters: [{ key: 'n', type: 'number', default: 'not-a-number' }],
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'invalid enum default',
        commandPayload({
          body: 'echo {{mode}}',
          parameters: [
            { key: 'mode', type: 'enum', options: ['sshd', 'nginx'], default: 'apache' },
          ],
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'invalid boolean default',
        commandPayload({
          body: 'echo {{force}}',
          parameters: [{ key: 'force', type: 'boolean', default: 'yes' }],
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'invalid string default pattern',
        commandPayload({
          body: 'echo {{path}}',
          parameters: [
            { key: 'path', type: 'string', pattern: '^/[a-z]+$', default: '/BAD' },
          ],
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'too many parameters',
        commandPayload({
          body: 'uptime',
          parameters: Array.from({ length: SCRIPT_MAX_PARAMETERS + 1 }, (_, index) => ({
            key: `p${index}`,
            type: 'string' as const,
          })),
        }),
        'business.cmdb.script.parametersInvalid',
      ],
      [
        'command with checks',
        commandPayload({ checks: [{ id: 'a', command: 'true' }] }),
        'business.cmdb.script.checksInvalid',
      ],
      [
        'inspection with body',
        inspectionPayload({ body: 'uname -s' }),
        'business.cmdb.script.bodyInvalid',
      ],
      ['inspection without checks', inspectionPayload({ checks: [] }), 'business.cmdb.script.checksInvalid'],
      [
        'inspection too many checks',
        inspectionPayload({
          checks: Array.from({ length: SCRIPT_MAX_CHECKS + 1 }, (_, index) => ({
            id: `c${index}`,
            command: 'true',
          })),
        }),
        'business.cmdb.script.checksInvalid',
      ],
      [
        'inspection duplicate id',
        inspectionPayload({
          checks: [
            { id: 'dup', command: 'true' },
            { id: 'dup', command: 'true' },
          ],
        }),
        'business.cmdb.script.checksInvalid',
      ],
      [
        'inspection invalid id',
        inspectionPayload({ checks: [{ id: 'Bad ID', command: 'true' }] }),
        'business.cmdb.script.checksInvalid',
      ],
      [
        'inspection undeclared placeholder',
        inspectionPayload({ checks: [{ id: 'a', command: 'echo {{missing}}' }] }),
        'business.cmdb.script.checksInvalid',
      ],
      [
        'inspection optional placeholder without default',
        inspectionPayload({
          parameters: [{ key: 'target', type: 'string', required: false }],
          checks: [{ id: 'a', command: 'echo {{target}}' }],
        }),
        'business.cmdb.script.checksInvalid',
      ],
      [
        'inspection timeout high',
        inspectionPayload({ timeoutSeconds: 31 }),
        'business.cmdb.script.timeoutInvalid',
      ],
    ];
    for (const [label, payload, want] of cases) {
      expect(validateScriptPayload(payload), label).toBe(want);
    }
  });

  it('rejects definitions larger than the 48 KiB canonical limit', () => {
    const parameters = Array.from({ length: SCRIPT_MAX_PARAMETERS }, (_, index) => ({
      key: `p${index}`,
      type: 'enum' as const,
      options: Array.from({ length: 50 }, (__, optionIndex) => `${index}-${optionIndex}-${'a'.repeat(90)}`),
    }));
    expect(
      validateScriptPayload(commandPayload({ body: 'uptime', parameters })),
    ).toBe('business.cmdb.script.definitionTooLong');
  });

  it('builds defaults, validates transient values and collects payloads', () => {
    const defs: ScriptParameterDef[] = [
      {
        key: 'path',
        type: 'string',
        required: true,
        default: '/tmp',
        pattern: '^/[A-Za-z0-9._/-]*$',
        maxLength: 20,
      },
      { key: 'count', type: 'number', min: 1, max: 10, default: '3' },
      { key: 'mode', type: 'enum', options: ['sshd', 'nginx'], default: 'sshd' },
      { key: 'force', type: 'boolean', default: 'true' },
      { key: 'note', type: 'string' },
    ];
    const defaults = buildDefaultScriptParams(defs);
    expect(defaults).toEqual({
      path: '/tmp',
      count: 3,
      mode: 'sshd',
      force: true,
      note: '',
    });
    expect(validateScriptParamValues(defs, defaults)).toEqual({});

    const errors = validateScriptParamValues(defs, {
      path: 'relative/path',
      count: 11,
      mode: 'apache',
      force: 'true',
      note: 'x',
      extra: 'undeclared',
    });
    expect(errors).toEqual({
      path: 'business.cmdb.script.paramInvalid',
      count: 'business.cmdb.script.paramRange',
      mode: 'business.cmdb.script.paramRange',
      force: 'business.cmdb.script.paramType',
      extra: 'business.cmdb.script.paramInvalid',
    });

    expect(
      validateScriptParamValues(defs, {
        path: '',
        count: 'five' as never,
        mode: 'sshd',
        force: true,
        note: 'x'.repeat(501),
      }),
    ).toEqual({
      path: 'business.cmdb.script.paramRequired',
      count: 'business.cmdb.script.paramType',
      note: 'business.cmdb.script.paramRange',
    });

    const payload = collectScriptRunParams(defs, {
      path: '/var/log',
      count: 2,
      mode: 'nginx',
      force: false,
      note: '',
    });
    expect(payload).toEqual({
      path: '/var/log',
      count: 2,
      mode: 'nginx',
      force: false,
    });
    // Empty optional strings are omitted so backend defaults remain effective.
    expect(collectScriptRunParams(defs, { path: '/', note: '' })).toEqual({ path: '/' });
  });
});
