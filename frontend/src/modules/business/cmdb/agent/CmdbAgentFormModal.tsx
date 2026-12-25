import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Form, Input, Select, Space } from '@arco-design/web-react';
import { AppModal } from '../../../../components';
import { getHostList, type HostRow } from '../host/api';
import { requestErrorKey } from '../host/requestErrorKey';
import { validateAgentDraft, type AgentPayload, type AgentRow } from './agentDsl';
import '../cmdb.css';

interface CmdbAgentFormModalProps {
  readonly visible: boolean;
  readonly agent: AgentRow | null;
  readonly onClose: () => void;
  readonly onSubmit: (payload: AgentPayload) => Promise<void>;
}

interface AgentFormValues {
  name?: string;
  hostId?: number;
}

const HOST_CANDIDATE_LIMIT = 100;

export default function CmdbAgentFormModal({
  visible,
  agent,
  onClose,
  onSubmit,
}: Readonly<CmdbAgentFormModalProps>) {
  const { t } = useTranslation();
  const [form] = Form.useForm<AgentFormValues>();
  const [hosts, setHosts] = useState<HostRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [errorKey, setErrorKey] = useState('');
  const [hostReload, setHostReload] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  useEffect(() => {
    if (!visible) {
      return;
    }
    queueMicrotask(() => {
      form.resetFields();
      form.setFieldsValue({ name: agent?.name || '', hostId: agent?.hostId });
      setErrorKey('');
      setSubmitting(false);
    });
  }, [visible, agent, form]);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) {
        return;
      }
      setLoading(true);
      setLoadError('');
      setHosts([]);
    });
    getHostList({ page: 1, pageSize: HOST_CANDIDATE_LIMIT }, controller.signal)
      .then((resp) => {
        if (!controller.signal.aborted) {
          setHosts(resp.items || []);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(requestErrorKey(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [visible, hostReload]);

  const hostOptions = useMemo(() => {
    const options = hosts.map((host) => ({
      id: host.id,
      label: `${host.hostname} (${host.ip})`,
    }));
    const known = new Set(options.map((item) => item.id));
    if (agent && agent.hostId > 0 && !known.has(agent.hostId)) {
      const fallbackLabel = `#${agent.hostId}`;
      options.unshift({
        id: agent.hostId,
        label: agent.hostName
          ? `${agent.hostName} (${agent.hostIp || fallbackLabel})`
          : fallbackLabel,
      });
    }
    return options;
  }, [agent, hosts]);

  const handleSubmit = useCallback(async () => {
    if (submitting) {
      return;
    }
    let values: AgentFormValues;
    try {
      values = await form.validate();
    } catch {
      return;
    }
    const hostId = Number(values.hostId || 0);
    const draftError = validateAgentDraft({ name: values.name || '', hostId });
    if (draftError) {
      setErrorKey(draftError);
      return;
    }
    setSubmitting(true);
    setErrorKey('');
    try {
      await onSubmit({ name: (values.name || '').trim(), hostId });
    } catch (submitError) {
      setErrorKey(requestErrorKey(submitError));
    } finally {
      setSubmitting(false);
    }
  }, [form, onSubmit, submitting]);

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={
        agent
          ? t('business.cmdb.agent.form.editTitle')
          : t('business.cmdb.agent.form.createTitle')
      }
      size="md"
      unmountOnExit
      footer={null}
    >
      <Form form={form} layout="vertical" onSubmit={handleSubmit} className="cmdb-agent-form">
        {loading ? <Alert type="info" content={t('business.cmdb.agent.form.loadingHosts')} /> : null}
        {loadError ? (
          <Alert
            type="error"
            content={translateKey(loadError)}
            action={
              <Button size="small" onClick={() => setHostReload((value) => value + 1)}>
                {t('common.retry')}
              </Button>
            }
          />
        ) : null}
        {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
        <Form.Item
          label={t('business.cmdb.agent.field.name')}
          field="name"
          rules={[{ required: true, message: t('common.required') }]}
        >
          <Input
            aria-label={t('business.cmdb.agent.field.name')}
            placeholder={t('business.cmdb.agent.field.namePlaceholder')}
            maxLength={100}
          />
        </Form.Item>
        <Form.Item
          label={t('business.cmdb.agent.field.host')}
          field="hostId"
          rules={[{ required: true, message: t('common.required') }]}
          extra={
            hosts.length >= HOST_CANDIDATE_LIMIT ? (
              <span>{t('business.cmdb.agent.form.hostLimitNote')}</span>
            ) : undefined
          }
        >
          <Select
            aria-label={t('business.cmdb.agent.field.host')}
            placeholder={t('business.cmdb.agent.field.hostPlaceholder')}
            loading={loading}
            disabled={loading}
            showSearch
            allowClear={false}
          >
            {hostOptions.map((option) => (
              <Select.Option key={option.id} value={option.id}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
        <Space className="cmdb-agent-form__actions">
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="primary" loading={submitting} onClick={() => void handleSubmit()}>
            {agent ? t('common.save') : t('common.create')}
          </Button>
        </Space>
      </Form>
    </AppModal>
  );
}
