import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
  Typography,
} from '@arco-design/web-react';
import { IconDelete, IconPlus } from '@arco-design/web-react/icon';
import { AppModal, SubmitBar } from '../../../../components';
import { requestErrorKey } from '../host/requestErrorKey';
import {
  SCRIPT_KINDS,
  SCRIPT_MAX_CHECKS,
  SCRIPT_MAX_PARAMETERS,
  SCRIPT_PARAM_TYPES,
  SCRIPT_STATUSES,
  scriptTimeoutRange,
  validateScriptPayload,
  type ScriptCheckDef,
  type ScriptKind,
  type ScriptParameterDef,
  type ScriptParameterType,
  type ScriptPayload,
  type ScriptRow,
  type ScriptStatus,
} from './scriptDsl';

interface CmdbScriptFormModalProps {
  readonly visible: boolean;
  readonly script: ScriptRow | null;
  readonly onClose: () => void;
  readonly onSubmit: (payload: ScriptPayload) => Promise<void>;
}

interface ScriptFormValues {
  key: string;
  name: string;
  description?: string;
  kind: ScriptKind;
  status: ScriptStatus;
  timeoutSeconds: number;
  body?: string;
}

interface ParameterDraft {
  key: string;
  label: string;
  type: ScriptParameterType;
  required: boolean;
  default: string;
  pattern: string;
  min?: number;
  max?: number;
  optionsText: string;
  maxLength?: number;
  description: string;
}

interface CheckDraft {
  id: string;
  label: string;
  command: string;
  expectExitCode: number;
  expectContains: string;
  warnOnly: boolean;
}

function toParameterDraft(def?: ScriptParameterDef): ParameterDraft {
  return {
    key: def?.key || '',
    label: def?.label || '',
    type: def?.type || 'string',
    required: Boolean(def?.required),
    default: def?.default || '',
    pattern: def?.pattern || '',
    min: def?.min,
    max: def?.max,
    optionsText: (def?.options || []).join(', '),
    maxLength: def?.maxLength,
    description: def?.description || '',
  };
}

function toParameterPayload(draft: ParameterDraft): ScriptParameterDef {
  const type = draft.type;
  const def: ScriptParameterDef = {
    key: draft.key.trim(),
    type,
  };
  if (draft.label.trim()) def.label = draft.label.trim();
  if (draft.required) def.required = true;
  if (draft.default.trim()) def.default = draft.default.trim();
  if (draft.description.trim()) def.description = draft.description.trim();
  if (type === 'string' || type === 'enum') {
    if (draft.maxLength) def.maxLength = draft.maxLength;
    if (draft.pattern.trim()) def.pattern = draft.pattern.trim();
  }
  if (type === 'enum') {
    def.options = draft.optionsText
      .split(/[,\n]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (type === 'number') {
    if (typeof draft.min === 'number' && Number.isFinite(draft.min)) def.min = draft.min;
    if (typeof draft.max === 'number' && Number.isFinite(draft.max)) def.max = draft.max;
  }
  return def;
}

function toCheckDraft(check?: ScriptCheckDef): CheckDraft {
  return {
    id: check?.id || '',
    label: check?.label || '',
    command: check?.command || '',
    expectExitCode: check?.expectExitCode ?? 0,
    expectContains: check?.expectContains || '',
    warnOnly: Boolean(check?.warnOnly),
  };
}

function toCheckPayload(draft: CheckDraft): ScriptCheckDef {
  const check: ScriptCheckDef = {
    id: draft.id.trim(),
    command: draft.command.trim(),
    expectExitCode: Number.isInteger(draft.expectExitCode) ? draft.expectExitCode : 0,
  };
  if (draft.label.trim()) check.label = draft.label.trim();
  if (draft.expectContains.trim()) check.expectContains = draft.expectContains.trim();
  if (draft.warnOnly) check.warnOnly = true;
  return check;
}

export default function CmdbScriptFormModal({
  visible,
  script,
  onClose,
  onSubmit,
}: Readonly<CmdbScriptFormModalProps>) {
  const { t } = useTranslation();
  const [form] = Form.useForm<ScriptFormValues>();
  const watchedKind = Form.useWatch('kind', form);
  const kind: ScriptKind = watchedKind || script?.kind || 'command';
  const timeoutRange = scriptTimeoutRange(kind);
  const [parameters, setParameters] = useState<ParameterDraft[]>([]);
  const [checks, setChecks] = useState<CheckDraft[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState('');

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  useEffect(() => {
    if (!visible) {
      return;
    }
    queueMicrotask(() => {
      if (script) {
        form.setFieldsValue({
          key: script.key,
          name: script.name,
          description: script.description,
          kind: script.kind,
          status: script.status,
          timeoutSeconds: script.timeoutSeconds,
          body: script.body,
        });
        setParameters(script.parameters.map(toParameterDraft));
        setChecks(script.checks.map(toCheckDraft));
      } else {
        form.resetFields();
        form.setFieldsValue({
          key: '',
          name: '',
          description: '',
          kind: 'command',
          status: 'active',
          timeoutSeconds: scriptTimeoutRange('command').fallback,
          body: '',
        });
        setParameters([]);
        setChecks([]);
      }
      setErrorKey('');
      setSubmitting(false);
    });
  }, [visible, script, form]);

  const updateParameter = useCallback((index: number, patch: Partial<ParameterDraft>) => {
    setParameters((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    );
  }, []);

  const updateCheck = useCallback((index: number, patch: Partial<CheckDraft>) => {
    setChecks((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)),
    );
  }, []);

  const handleKindChange = (nextKind: ScriptKind) => {
    const previousKind = form.getFieldValue('kind') === 'inspection' ? 'inspection' : 'command';
    const currentTimeout = form.getFieldValue('timeoutSeconds');
    if (
      typeof currentTimeout !== 'number' ||
      currentTimeout === scriptTimeoutRange(previousKind).fallback
    ) {
      form.setFieldValue('timeoutSeconds', scriptTimeoutRange(nextKind).fallback);
    }
  };

  const handleSubmit = async () => {
    if (submitting) {
      return;
    }
    let values: ScriptFormValues;
    try {
      values = await form.validate();
    } catch {
      return;
    }
    const scriptKind: ScriptKind = values.kind;
    const payload: ScriptPayload = {
      key: (values.key || '').trim(),
      name: (values.name || '').trim(),
      description: (values.description || '').trim(),
      kind: scriptKind,
      body: scriptKind === 'command' ? (values.body || '').trim() : '',
      parameters: parameters.map(toParameterPayload),
      checks: scriptKind === 'inspection' ? checks.map(toCheckPayload) : [],
      timeoutSeconds: Number(values.timeoutSeconds),
      status: values.status,
    };
    const validationError = validateScriptPayload(payload);
    if (validationError) {
      setErrorKey(validationError);
      return;
    }
    setSubmitting(true);
    setErrorKey('');
    try {
      await onSubmit(payload);
    } catch (error) {
      setErrorKey(requestErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  };

  const defaultBodyHint =
    kind === 'inspection'
      ? t('business.cmdb.script.form.inspectionHint')
      : t('business.cmdb.script.form.commandHint');

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={
        script
          ? t('business.cmdb.script.form.editTitle')
          : t('business.cmdb.script.form.createTitle')
      }
      size="xl"
      unmountOnExit
      footer={null}
    >
      <Form form={form} layout="vertical" onSubmit={handleSubmit} className="cmdb-script-form">
        <div className="cmdb-script-form__top">
          <Form.Item
            label={t('business.cmdb.script.field.key')}
            field="key"
            rules={[{ required: true, message: t('common.required') }]}
          >
            <Input
              disabled={Boolean(script)}
              placeholder="uptime"
              aria-label={t('business.cmdb.script.field.key')}
            />
          </Form.Item>
          <Form.Item
            label={t('business.cmdb.script.field.name')}
            field="name"
            rules={[{ required: true, message: t('common.required') }]}
          >
            <Input aria-label={t('business.cmdb.script.field.name')} />
          </Form.Item>
          <Form.Item label={t('business.cmdb.script.field.kind')} field="kind">
            <Select disabled={Boolean(script)} onChange={handleKindChange}>
              {SCRIPT_KINDS.map((item) => (
                <Select.Option key={item} value={item}>
                  {t(`business.cmdb.script.kind.${item}`)}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item label={t('business.cmdb.script.field.status')} field="status">
            <Select>
              {SCRIPT_STATUSES.map((item) => (
                <Select.Option key={item} value={item}>
                  {t(`business.cmdb.script.status.${item}`)}
                </Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item label={t('business.cmdb.script.field.timeout')} field="timeoutSeconds">
            <InputNumber
              min={timeoutRange.min}
              max={timeoutRange.max}
              precision={0}
              step={1}
              className="ops-full-width"
            />
          </Form.Item>
        </div>
        <Form.Item label={t('business.cmdb.script.field.description')} field="description">
          <Input.TextArea
            autoSize={{ minRows: 2, maxRows: 4 }}
            aria-label={t('business.cmdb.script.field.description')}
          />
        </Form.Item>
        <Alert type="info" content={defaultBodyHint} className="cmdb-script-form__hint" />
        {kind === 'command' ? (
          <Form.Item
            label={t('business.cmdb.script.field.body')}
            field="body"
            rules={[{ required: true, message: t('business.cmdb.script.bodyRequired') }]}
            extra={t('business.cmdb.script.form.placeholderHint')}
          >
            <Input.TextArea
              autoSize={{ minRows: 4, maxRows: 10 }}
              placeholder="df -h -- {{path}}"
              aria-label={t('business.cmdb.script.field.body')}
            />
          </Form.Item>
        ) : (
          <div className="cmdb-script-editor-block">
            <div className="cmdb-script-editor-block__head">
              <Typography.Text className="form-section__title">
                {t('business.cmdb.script.field.checks')}
              </Typography.Text>
              <Button
                type="dashed"
                size="small"
                icon={<IconPlus />}
                disabled={checks.length >= SCRIPT_MAX_CHECKS}
                onClick={() => setChecks((current) => [...current, toCheckDraft()])}
              >
                {t('business.cmdb.script.form.addCheck')}
              </Button>
            </div>
            {checks.length === 0 ? (
              <Alert type="warning" content={t('business.cmdb.script.form.noChecks')} />
            ) : (
              <Space direction="vertical" size={10} className="ops-full-width">
                {checks.map((check, index) => (
                  <div key={index} className="cmdb-script-editor-card">
                    <div className="cmdb-script-editor-card__head">
                      <Typography.Text className="cmdb-script-editor-card__title">
                        {t('business.cmdb.script.form.checkN', { index: index + 1 })}
                      </Typography.Text>
                      <Button
                        size="mini"
                        type="text"
                        status="danger"
                        icon={<IconDelete />}
                        onClick={() =>
                          setChecks((current) =>
                            current.filter((_, itemIndex) => itemIndex !== index),
                          )
                        }
                        aria-label={t('common.delete')}
                      >
                        {t('common.delete')}
                      </Button>
                    </div>
                    <div className="cmdb-script-check-grid">
                      <label className="cmdb-script-field">
                        <span>{t('business.cmdb.script.check.id')}</span>
                        <Input
                          value={check.id}
                          placeholder="kernel"
                          onChange={(value) => updateCheck(index, { id: value })}
                        />
                      </label>
                      <label className="cmdb-script-field">
                        <span>{t('business.cmdb.script.check.label')}</span>
                        <Input
                          value={check.label}
                          onChange={(value) => updateCheck(index, { label: value })}
                        />
                      </label>
                      <label className="cmdb-script-field cmdb-script-field--wide">
                        <span>{t('business.cmdb.script.check.command')}</span>
                        <Input
                          value={check.command}
                          placeholder="uname -s"
                          onChange={(value) => updateCheck(index, { command: value })}
                        />
                      </label>
                      <label className="cmdb-script-field">
                        <span>{t('business.cmdb.script.check.expectExitCode')}</span>
                        <InputNumber
                          min={0}
                          max={255}
                          precision={0}
                          value={check.expectExitCode}
                          onChange={(value) =>
                            updateCheck(index, {
                              expectExitCode: typeof value === 'number' ? Math.round(value) : 0,
                            })
                          }
                        />
                      </label>
                      <label className="cmdb-script-field">
                        <span>{t('business.cmdb.script.check.expectContains')}</span>
                        <Input
                          value={check.expectContains}
                          onChange={(value) => updateCheck(index, { expectContains: value })}
                        />
                      </label>
                      <label className="cmdb-script-field cmdb-script-field--inline">
                        <span>{t('business.cmdb.script.check.warnOnly')}</span>
                        <Switch
                          checked={check.warnOnly}
                          onChange={(checked) => updateCheck(index, { warnOnly: checked })}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </Space>
            )}
          </div>
        )}
        <div className="cmdb-script-editor-block">
          <div className="cmdb-script-editor-block__head">
            <Typography.Text className="form-section__title">
              {t('business.cmdb.script.field.parameters')}
            </Typography.Text>
            <Button
              type="dashed"
              size="small"
              icon={<IconPlus />}
              disabled={parameters.length >= SCRIPT_MAX_PARAMETERS}
              onClick={() => setParameters((current) => [...current, toParameterDraft()])}
            >
              {t('business.cmdb.script.form.addParameter')}
            </Button>
          </div>
          {parameters.length === 0 ? (
            <Typography.Text type="secondary">
              {t('business.cmdb.script.form.noParameters')}
            </Typography.Text>
          ) : (
            <Space direction="vertical" size={10} className="ops-full-width">
              {parameters.map((parameter, index) => (
                <div key={index} className="cmdb-script-editor-card">
                  <div className="cmdb-script-editor-card__head">
                    <Typography.Text className="cmdb-script-editor-card__title">
                      {t('business.cmdb.script.form.parameterN', { index: index + 1 })}
                    </Typography.Text>
                    <Button
                      size="mini"
                      type="text"
                      status="danger"
                      icon={<IconDelete />}
                      onClick={() =>
                        setParameters((current) =>
                          current.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                      aria-label={t('common.delete')}
                    >
                      {t('common.delete')}
                    </Button>
                  </div>
                  <div className="cmdb-script-param-grid">
                    <label className="cmdb-script-field">
                      <span>{t('business.cmdb.script.param.key')}</span>
                      <Input
                        value={parameter.key}
                        placeholder="path"
                        onChange={(value) => updateParameter(index, { key: value })}
                      />
                    </label>
                    <div className="cmdb-script-field">
                      <span>{t('business.cmdb.script.param.type')}</span>
                      <Select
                        value={parameter.type}
                        aria-label={t('business.cmdb.script.param.type')}
                        onChange={(value) =>
                          updateParameter(index, { type: value as ScriptParameterType })
                        }
                      >
                        {SCRIPT_PARAM_TYPES.map((item) => (
                          <Select.Option key={item} value={item}>
                            {t(`business.cmdb.script.paramType.${item}`)}
                          </Select.Option>
                        ))}
                      </Select>
                    </div>
                    <label className="cmdb-script-field">
                      <span>{t('business.cmdb.script.param.label')}</span>
                      <Input
                        value={parameter.label}
                        onChange={(value) => updateParameter(index, { label: value })}
                      />
                    </label>
                    <label className="cmdb-script-field">
                      <span>{t('business.cmdb.script.param.default')}</span>
                      <Input
                        value={parameter.default}
                        onChange={(value) => updateParameter(index, { default: value })}
                      />
                    </label>
                    <label className="cmdb-script-field cmdb-script-field--inline">
                      <span>{t('business.cmdb.script.param.required')}</span>
                      <Switch
                        checked={parameter.required}
                        onChange={(checked) => updateParameter(index, { required: checked })}
                      />
                    </label>
                    {parameter.type === 'string' || parameter.type === 'enum' ? (
                      <>
                        <label className="cmdb-script-field">
                          <span>{t('business.cmdb.script.param.maxLength')}</span>
                          <InputNumber
                            min={0}
                            max={500}
                            precision={0}
                            value={parameter.maxLength}
                            onChange={(value) =>
                              updateParameter(index, {
                                maxLength:
                                  typeof value === 'number' && Number.isFinite(value)
                                    ? Math.round(value)
                                    : undefined,
                              })
                            }
                          />
                        </label>
                        <label className="cmdb-script-field">
                          <span>{t('business.cmdb.script.param.pattern')}</span>
                          <Input
                            value={parameter.pattern}
                            placeholder="^/[A-Za-z0-9._/-]*$"
                            onChange={(value) => updateParameter(index, { pattern: value })}
                          />
                        </label>
                      </>
                    ) : null}
                    {parameter.type === 'enum' ? (
                      <label className="cmdb-script-field cmdb-script-field--wide">
                        <span>{t('business.cmdb.script.param.options')}</span>
                        <Input
                          value={parameter.optionsText}
                          placeholder="sshd, nginx"
                          onChange={(value) => updateParameter(index, { optionsText: value })}
                        />
                      </label>
                    ) : null}
                    {parameter.type === 'number' ? (
                      <>
                        <label className="cmdb-script-field">
                          <span>{t('business.cmdb.script.param.min')}</span>
                          <InputNumber
                            value={parameter.min}
                            onChange={(value) =>
                              updateParameter(index, {
                                min: typeof value === 'number' && Number.isFinite(value) ? value : undefined,
                              })
                            }
                          />
                        </label>
                        <label className="cmdb-script-field">
                          <span>{t('business.cmdb.script.param.max')}</span>
                          <InputNumber
                            value={parameter.max}
                            onChange={(value) =>
                              updateParameter(index, {
                                max: typeof value === 'number' && Number.isFinite(value) ? value : undefined,
                              })
                            }
                          />
                        </label>
                      </>
                    ) : null}
                    <label className="cmdb-script-field cmdb-script-field--wide">
                      <span>{t('business.cmdb.script.param.description')}</span>
                      <Input
                        value={parameter.description}
                        onChange={(value) => updateParameter(index, { description: value })}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </Space>
          )}
        </div>
        {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
        <SubmitBar
          onCancel={onClose}
          loading={submitting}
          submitText={script ? t('common.save') : t('common.create')}
        />
      </Form>
    </AppModal>
  );
}
