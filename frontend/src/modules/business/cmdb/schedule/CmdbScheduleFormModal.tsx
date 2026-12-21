import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Form,
  Input,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from '@arco-design/web-react';
import { AppModal, SubmitBar } from '../../../../components';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import { getHostList, type HostRow } from '../host/api';
import { requestErrorKey } from '../host/requestErrorKey';
import { getScriptDetail, getScriptList } from '../script/api';
import CmdbScriptParamFields from '../script/CmdbScriptParamFields';
import {
  buildDefaultScriptParams,
  collectScriptRunParams,
  scriptKindLabelKey,
  validateScriptParamValues,
  type ScriptKind,
  type ScriptParamValue,
  type ScriptParamValues,
  type ScriptRow,
} from '../script/scriptDsl';
import { previewSchedule } from './api';
import {
  filterScriptParamsForValues,
  normalizeCronExpression,
  SCHEDULE_MAX_HOSTS,
  scriptAllowedForSchedule,
  validateScheduleDraft,
  type ScheduleParamPayload,
  type SchedulePayload,
  type SchedulePreviewResponse,
  type ScheduleRow,
} from './scheduleDsl';
import '../cmdb.css';

interface CmdbScheduleFormModalProps {
  readonly visible: boolean;
  readonly schedule: ScheduleRow | null;
  readonly onClose: () => void;
  readonly onSubmit: (payload: SchedulePayload) => Promise<void>;
}

interface ScheduleFormValues {
  name: string;
  description?: string;
  scriptId: number;
  cronExpr: string;
  timezone: string;
}

function groupScripts(scripts: ScriptRow[]) {
  const groups: Array<{ kind: ScriptKind; items: ScriptRow[] }> = [
    { kind: 'command', items: [] },
    { kind: 'inspection', items: [] },
  ];
  for (const script of scripts) {
    const group = groups.find((item) => item.kind === script.kind);
    if (group) {
      group.items.push(script);
    }
  }
  return groups.filter((group) => group.items.length > 0);
}

export default function CmdbScheduleFormModal({
  visible,
  schedule,
  onClose,
  onSubmit,
}: Readonly<CmdbScheduleFormModalProps>) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [form] = Form.useForm<ScheduleFormValues>();
  const watchedScriptId = Form.useWatch('scriptId', form);
  const canCommand = hasPerm('business:cmdb:host:command-exec');
  const canInspect = hasPerm('business:cmdb:host:inspect');

  const [scripts, setScripts] = useState<ScriptRow[]>([]);
  const [hosts, setHosts] = useState<HostRow[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [optionsError, setOptionsError] = useState('');
  const [optionsReload, setOptionsReload] = useState(0);
  const [hostIds, setHostIds] = useState<number[]>([]);
  const [params, setParams] = useState<ScriptParamValues>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [enabled, setEnabled] = useState(true);
  const [preview, setPreview] = useState<SchedulePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewErrorKey, setPreviewErrorKey] = useState('');
  const [errorKey, setErrorKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const lastScriptIdRef = useRef(0);
  const previewAbortRef = useRef<AbortController | null>(null);

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  const clearPreview = useCallback(() => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    setPreview(null);
    setPreviewErrorKey('');
    setPreviewLoading(false);
  }, []);

  useEffect(() => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    if (!visible) {
      queueMicrotask(() => {
        setPreview(null);
        setPreviewErrorKey('');
        setPreviewLoading(false);
      });
      return;
    }
    queueMicrotask(() => {
      form.resetFields();
      form.setFieldsValue({
        name: schedule?.name || '',
        description: schedule?.description || '',
        scriptId: schedule?.scriptId,
        cronExpr: schedule?.cronExpr || '*/5 * * * *',
        timezone: schedule?.timezone || 'UTC',
      });
      lastScriptIdRef.current = schedule?.scriptId || 0;
      setHostIds(schedule?.hostIds || []);
      setParams(schedule ? { ...schedule.params } : {});
      setFieldErrors({});
      setEnabled(schedule?.enabled ?? true);
      setPreview(null);
      setPreviewErrorKey('');
      setPreviewLoading(false);
      setErrorKey('');
      setSubmitting(false);
    });
  }, [visible, schedule, form]);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) {
        return;
      }
      setOptionsLoading(true);
      setOptionsError('');
      setScripts([]);
      setHosts([]);
    });
    let scriptError = '';
    let hostError = '';
    const loadScripts = getScriptList({ status: 'active' }, controller.signal)
      .then(async (rows) => {
        if (controller.signal.aborted) {
          return;
        }
        let next = rows.filter((row) => scriptAllowedForSchedule(row, canCommand, canInspect));
        if (schedule && !next.some((row) => row.id === schedule.scriptId)) {
          try {
            const detail = await getScriptDetail(schedule.scriptId, controller.signal);
            if (!controller.signal.aborted) {
              next = [detail, ...next];
            }
          } catch {
            // A deleted referenced script stays unselected; user can choose another.
          }
        }
        if (!controller.signal.aborted) {
          setScripts(next);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          scriptError = requestErrorKey(error);
        }
      });
    const loadHosts = getHostList({ page: 1, pageSize: 100 }, controller.signal)
      .then((resp) => {
        if (!controller.signal.aborted) {
          setHosts(resp.items || []);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          hostError = requestErrorKey(error);
        }
      });
    void Promise.all([loadScripts, loadHosts]).then(() => {
      if (controller.signal.aborted) {
        return;
      }
      setOptionsLoading(false);
      if (scriptError || hostError) {
        setOptionsError(scriptError || hostError);
      }
    });
    return () => controller.abort();
  }, [visible, schedule, optionsReload, canCommand, canInspect]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    const nextId = Number(watchedScriptId || 0);
    if (!nextId || nextId === lastScriptIdRef.current) {
      return;
    }
    lastScriptIdRef.current = nextId;
    const selected = scripts.find((item) => item.id === nextId);
    setParams(selected ? buildDefaultScriptParams(selected.parameters) : {});
    setFieldErrors({});
    clearPreview();
    setErrorKey('');
  }, [visible, watchedScriptId, scripts, clearPreview]);

  const selectedScript = useMemo(
    () => scripts.find((item) => item.id === Number(watchedScriptId || 0)) || null,
    [scripts, watchedScriptId],
  );

  const effectiveParams = useMemo(
    () => filterScriptParamsForValues(selectedScript?.parameters || [], params),
    [params, selectedScript],
  );

  const groupedScripts = useMemo(() => groupScripts(scripts), [scripts]);

  const hostOptions = useMemo(() => {
    const options = hosts.map((host) => ({
      id: host.id,
      label: `${host.hostname} (${host.ip})`,
    }));
    const known = new Set(options.map((item) => item.id));
    for (const id of hostIds) {
      if (!known.has(id)) {
        options.push({ id, label: `#${id}` });
      }
    }
    return options;
  }, [hostIds, hosts]);

  const updateParam = useCallback((key: string, value: ScriptParamValue) => {
    setParams((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) {
        return current;
      }
      const next = { ...current };
      delete next[key];
      return next;
    });
  }, []);

  const handlePreview = useCallback(async () => {
    if (previewLoading) {
      return;
    }
    const formValues = form.getFieldsValue();
    const cronExpr = normalizeCronExpression(formValues.cronExpr || '');
    const timezone = (formValues.timezone || '').trim();
    if (!cronExpr || cronExpr.split(' ').length !== 5) {
      setPreviewErrorKey('business.cmdb.schedule.cronInvalid');
      setPreview(null);
      return;
    }
    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;
    setPreviewLoading(true);
    setPreviewErrorKey('');
    try {
      const response = await previewSchedule({ cronExpr, timezone }, controller.signal);
      if (!controller.signal.aborted && previewAbortRef.current === controller) {
        setPreview(response);
      }
    } catch (error) {
      if (!controller.signal.aborted && previewAbortRef.current === controller) {
        setPreview(null);
        setPreviewErrorKey(requestErrorKey(error));
      }
    } finally {
      if (previewAbortRef.current === controller) {
        previewAbortRef.current = null;
        setPreviewLoading(false);
      }
    }
  }, [form, previewLoading]);

  const handleSubmit = useCallback(async () => {
    if (submitting) {
      return;
    }
    let values: ScheduleFormValues;
    try {
      values = await form.validate();
    } catch {
      return;
    }
    const scriptId = Number(values.scriptId || 0);
    const script = scripts.find((item) => item.id === scriptId) || null;
    const draftError = validateScheduleDraft({
      name: values.name || '',
      description: values.description || '',
      scriptId,
      hostIds,
      cronExpr: values.cronExpr || '',
      timezone: values.timezone || '',
    });
    if (draftError) {
      setErrorKey(draftError);
      return;
    }
    if (!script) {
      setErrorKey('business.cmdb.schedule.scriptRequired');
      return;
    }
    const paramErrors = validateScriptParamValues(script.parameters, effectiveParams);
    setFieldErrors(paramErrors);
    const firstParamError = Object.values(paramErrors)[0];
    if (firstParamError) {
      setErrorKey(firstParamError);
      return;
    }
    const payload: SchedulePayload = {
      name: (values.name || '').trim(),
      description: (values.description || '').trim(),
      scriptId,
      hostIds: [...hostIds],
      params: collectScriptRunParams(script.parameters, effectiveParams) as ScheduleParamPayload,
      cronExpr: normalizeCronExpression(values.cronExpr || ''),
      timezone: (values.timezone || '').trim() || 'UTC',
      enabled,
    };
    setSubmitting(true);
    setErrorKey('');
    try {
      await onSubmit(payload);
    } catch (error) {
      setErrorKey(requestErrorKey(error));
    } finally {
      setSubmitting(false);
    }
  }, [effectiveParams, enabled, form, hostIds, onSubmit, scripts, submitting]);

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={
        schedule
          ? t('business.cmdb.schedule.form.editTitle')
          : t('business.cmdb.schedule.form.createTitle')
      }
      size="xl"
      unmountOnExit
      footer={null}
    >
      <Form form={form} layout="vertical" onSubmit={handleSubmit} className="cmdb-schedule-form">
        {optionsLoading ? (
          <Alert type="info" content={t('business.cmdb.schedule.form.loadingOptions')} />
        ) : null}
        {optionsError ? (
          <Alert
            type="error"
            content={translateKey(optionsError)}
            action={
              <Button size="small" onClick={() => setOptionsReload((value) => value + 1)}>
                {t('common.retry')}
              </Button>
            }
          />
        ) : null}
        <div className="cmdb-schedule-form__top">
          <Form.Item
            label={t('business.cmdb.schedule.field.name')}
            field="name"
            rules={[{ required: true, message: t('common.required') }]}
          >
            <Input aria-label={t('business.cmdb.schedule.field.name')} />
          </Form.Item>
          <Form.Item
            label={t('business.cmdb.schedule.field.script')}
            field="scriptId"
            rules={[{ required: true, message: t('common.required') }]}
          >
            <Select
              aria-label={t('business.cmdb.schedule.field.script')}
              placeholder={t('business.cmdb.schedule.form.scriptPlaceholder')}
              disabled={optionsLoading}
            >
              {groupedScripts.map((group) => (
                <Select.OptGroup
                  key={group.kind}
                  label={t(scriptKindLabelKey(group.kind))}
                >
                  {group.items.map((item) => (
                    <Select.Option key={item.id} value={item.id}>
                      {`${item.name} (${item.key})`}
                    </Select.Option>
                  ))}
                </Select.OptGroup>
              ))}
            </Select>
          </Form.Item>
          <Form.Item
            label={t('business.cmdb.schedule.field.cron')}
            field="cronExpr"
            rules={[{ required: true, message: t('common.required') }]}
          >
            <Input
              aria-label={t('business.cmdb.schedule.field.cron')}
              placeholder="*/5 * * * *"
              onChange={clearPreview}
            />
          </Form.Item>
          <Form.Item
            label={t('business.cmdb.schedule.field.timezone')}
            field="timezone"
            rules={[{ required: true, message: t('common.required') }]}
          >
            <Input
              aria-label={t('business.cmdb.schedule.field.timezone')}
              placeholder="UTC"
              onChange={clearPreview}
            />
          </Form.Item>
          <Form.Item label={t('business.cmdb.schedule.field.enabled')}>
            <Space size={8} align="center">
              <Switch
                checked={enabled}
                onChange={(checked) => setEnabled(checked)}
                aria-label={t('business.cmdb.schedule.field.enabled')}
              />
              <Typography.Text type="secondary">
                {enabled
                  ? t('business.cmdb.schedule.status.enabled')
                  : t('business.cmdb.schedule.status.disabled')}
              </Typography.Text>
            </Space>
          </Form.Item>
        </div>
        <Form.Item label={t('business.cmdb.schedule.field.description')} field="description">
          <Input.TextArea
            autoSize={{ minRows: 2, maxRows: 4 }}
            aria-label={t('business.cmdb.schedule.field.description')}
          />
        </Form.Item>
        <Form.Item
          label={t('business.cmdb.schedule.field.hosts')}
          extra={t('business.cmdb.schedule.form.hostsHint', { max: SCHEDULE_MAX_HOSTS })}
        >
          <Select
            mode="multiple"
            allowClear
            showSearch
            value={hostIds}
            loading={optionsLoading}
            aria-label={t('business.cmdb.schedule.field.hosts')}
            placeholder={t('business.cmdb.schedule.form.hostsPlaceholder')}
            onChange={(value) => {
              setHostIds((Array.isArray(value) ? value : []).map((item) => Number(item)));
              setErrorKey('');
            }}
          >
            {hostOptions.map((host) => (
              <Select.Option key={host.id} value={host.id}>
                {host.label}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
        <div className="cmdb-schedule-form__cron-preview">
          <Button onClick={() => void handlePreview()} loading={previewLoading}>
            {t('business.cmdb.schedule.form.preview')}
          </Button>
          {preview ? (
            <Space wrap size={6} align="center">
              <Tag color="arcoblue">{preview.cronExpr}</Tag>
              <Tag>{preview.timezone}</Tag>
              {preview.nextFireAt.map((item) => (
                <Tag key={item}>{formatDateTime(item)}</Tag>
              ))}
            </Space>
          ) : null}
          {previewErrorKey ? (
            <Typography.Text type="error">{translateKey(previewErrorKey)}</Typography.Text>
          ) : null}
        </div>
        {selectedScript ? (
          <div className="cmdb-script-editor-block">
            <Space wrap size={8} align="center">
              <Tag color={selectedScript.kind === 'inspection' ? 'purple' : 'arcoblue'}>
                {t(scriptKindLabelKey(selectedScript.kind))}
              </Tag>
              <Typography.Text>{`${selectedScript.name} (${selectedScript.key})`}</Typography.Text>
              {selectedScript.description ? (
                <Typography.Text type="secondary">{selectedScript.description}</Typography.Text>
              ) : null}
            </Space>
            {selectedScript.parameters.length > 0 ? (
              <CmdbScriptParamFields
                parameters={selectedScript.parameters}
                values={effectiveParams}
                fieldErrors={fieldErrors}
                disabled={submitting}
                onChange={updateParam}
                translateKey={translateKey}
              />
            ) : (
              <Typography.Text type="secondary">
                {t('business.cmdb.script.run.noParameters')}
              </Typography.Text>
            )}
          </div>
        ) : null}
        {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
        <SubmitBar
          onCancel={onClose}
          loading={submitting}
          submitText={schedule ? t('common.save') : t('common.create')}
        />
      </Form>
    </AppModal>
  );
}
