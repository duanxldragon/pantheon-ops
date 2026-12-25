import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Form, Input, InputNumber, Select, Button, Space, Popconfirm } from '@arco-design/web-react';
import { IconPlus, IconDelete } from '@arco-design/web-react/icon';
import type { CreateHostPayload, HostRow, LabelEntry } from './api';
import { getLabelSchemaOptions, type LabelSchemaRow } from '../label/api';
import { getBizScopeOptions, type BizScopeOptionItem } from '../../bizscope/api';
import { isFreeValueLabel, labelValueOptions } from '../label/options';
import SubmitBar from '../../../../components/patterns/actions/SubmitBar';
import '../../shared/ops-shared.css';

interface Props {
  readonly editing: HostRow | null;
  readonly ownershipEnabled?: boolean;
  readonly onSubmit: (values: CreateHostPayload) => void;
  readonly onCancel: () => void;
  readonly submitting: boolean;
}

type HostFormValues = Omit<CreateHostPayload, 'labels'> & {
  labels?: LabelEntry[];
};

const HOST_IP_PLACEHOLDER = '192.168.1.1'; // NOSONAR: example IP shown as a UI input placeholder, not infrastructure config.

export default function CmdbHostForm({
  editing,
  ownershipEnabled = true,
  onSubmit,
  onCancel,
  submitting,
}: Props) {
  const { t } = useTranslation();
  const [form] = Form.useForm();
  const [labelSchemas, setLabelSchemas] = useState<LabelSchemaRow[]>([]);
  const [scopeOptions, setScopeOptions] = useState<BizScopeOptionItem[]>([]);

  const loadLabelSchemas = useCallback(async () => {
    try {
      const result = await getLabelSchemaOptions({ status: 'enabled' });
      setLabelSchemas(result);
    } catch {
      setLabelSchemas([]);
    }
  }, []);

  const loadScopeOptions = useCallback(async () => {
    try {
      const result = await getBizScopeOptions();
      setScopeOptions(result);
    } catch {
      setScopeOptions([]);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      loadLabelSchemas();
      if (ownershipEnabled) {
        loadScopeOptions();
      } else {
        setScopeOptions([]);
      }
    });
  }, [loadLabelSchemas, loadScopeOptions, ownershipEnabled]);

  useEffect(() => {
    if (editing) {
      form.setFieldsValue({
        hostname: editing.hostname,
        ip: editing.ip,
        sshPort: editing.sshPort || 22,
        os: editing.os,
        osVersion: editing.osVersion,
        cpuCores: editing.cpuCores,
        memoryGb: editing.memoryGb,
        diskGb: editing.diskGb,
        businessScopeId: editing.businessScopeId || undefined,
        labels: editing.labelValues?.length
          ? editing.labelValues.map((l) => ({ key: l.key, val: l.val }))
          : [],
        owner: editing.owner,
        remark: editing.remark,
      });
    } else {
      form.resetFields();
      form.setFieldsValue({ sshPort: 22, os: 'linux', labels: [] });
    }
  }, [editing, form]);

  const handleFinish = async () => {
    const values = (await form.validate()) as HostFormValues;
    const labels = (values.labels || []).filter((label) => label.key && label.val);
    let submittedLabels: LabelEntry[] | undefined = labels;
    if (!editing && labels.length === 0) {
      submittedLabels = undefined;
    }
    const payload: CreateHostPayload = {
      ...values,
      labels: submittedLabels,
    };
    if (editing) {
      delete payload.businessScopeId;
    }
    onSubmit(payload);
  };

  const handleLabelKeyChange = (index: number) => {
    const labels = form.getFieldValue('labels') || [];
    labels[index] = { ...labels[index], val: undefined };
    form.setFieldValue('labels', labels);
  };

  const renderBusinessScopeField = () => {
    if (ownershipEnabled) {
      return (
        <Form.Item label={t('business.cmdb.host.businessScope')} field="businessScopeId">
          <Select
            allowClear
            disabled={Boolean(editing)}
            placeholder={t('business.cmdb.host.businessScopePlaceholder')}
          >
            {scopeOptions.map((item) => (
              <Select.Option key={item.id} value={item.id}>
                {item.name}
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
      );
    }
    if (editing?.businessScopeName) {
      return (
        <Form.Item label={t('business.cmdb.host.businessScope')}>
          <span>{editing.businessScopeName}</span>
        </Form.Item>
      );
    }
    return null;
  };

  return (
    <Form form={form} layout="vertical" onSubmit={handleFinish}>
      <Form.Item
        label={t('business.cmdb.host.hostname')}
        field="hostname"
        rules={[{ required: true, message: t('common.required') }]}
      >
        <Input />
      </Form.Item>
      <Form.Item
        label={t('business.cmdb.host.ip')}
        field="ip"
        rules={[{ required: true, message: t('common.required') }]}
      >
        <Input placeholder={HOST_IP_PLACEHOLDER} />
      </Form.Item>
      <Form.Item label={t('business.cmdb.host.sshPort')} field="sshPort">
        <InputNumber min={1} max={65535} />
      </Form.Item>
      <Form.Item
        label={t('business.cmdb.host.os')}
        field="os"
        rules={[{ required: true }]}
      >
        <Select>
          <Select.Option value="linux">{t('business.cmdb.host.os.linux')}</Select.Option>
          <Select.Option value="windows">{t('business.cmdb.host.os.windows')}</Select.Option>
        </Select>
      </Form.Item>
      <Form.Item label={t('business.cmdb.host.osVersion')} field="osVersion">
        <Input />
      </Form.Item>
      <Form.Item label={t('business.cmdb.host.cpuCores')} field="cpuCores">
        <InputNumber min={0} />
      </Form.Item>
      <Form.Item label={t('business.cmdb.host.memoryGb')} field="memoryGb">
        <InputNumber min={0} step={0.5} />
      </Form.Item>
      <Form.Item label={t('business.cmdb.host.diskGb')} field="diskGb">
        <InputNumber min={0} />
      </Form.Item>
      {renderBusinessScopeField()}
      <Form.Item label={t('business.cmdb.host.labels')}>
        <Form.List field="labels">
          {(fields, { add, remove }) => (
            <>
              {fields.map((field, index) => (
                <Space key={field.key} align="start" className="ops-mb-xs">
                  <Form.Item field={`labels[${index}].key`} noStyle>
                    <Select
                      allowCreate
                      showSearch
                      placeholder={t('business.cmdb.label.key')}
                      className="ops-select-160"
                      onChange={() => handleLabelKeyChange(index)}
                    >
                      {labelSchemas.map((schema) => (
                        <Select.Option key={schema.key} value={schema.key}>
                          {schema.name} ({schema.key})
                        </Select.Option>
                      ))}
                    </Select>
                  </Form.Item>
                  <Form.Item field={`labels[${index}].val`} noStyle>
                    <Select
                      allowCreate={isFreeValueLabel(
                        labelSchemas,
                        form.getFieldValue(`labels[${index}].key`),
                      )}
                      showSearch
                      placeholder={t('business.cmdb.label.val')}
                      className="ops-select-200"
                    >
                      {labelValueOptions(
                        labelSchemas,
                        form.getFieldValue(`labels[${index}].key`),
                      ).map((option) => (
                        <Select.Option key={option} value={option}>
                          {option}
                        </Select.Option>
                      ))}
                    </Select>
                  </Form.Item>
                  <Popconfirm title={t('common.deleteConfirm')} onOk={() => remove(index)}>
                    <Button
                      type="text"
                      status="danger"
                      icon={<IconDelete />}
                      aria-label={t('common.delete')}
                    />
                  </Popconfirm>
                </Space>
              ))}
              <Button type="dashed" icon={<IconPlus />} onClick={() => add()}>
                {t('business.cmdb.label.add')}
              </Button>
            </>
          )}
        </Form.List>
      </Form.Item>
      <Form.Item label={t('business.cmdb.host.owner')} field="owner">
        <Input />
      </Form.Item>
      <Form.Item label={t('business.cmdb.host.remark')} field="remark">
        <Input.TextArea />
      </Form.Item>
      <SubmitBar
        onCancel={onCancel}
        loading={submitting}
        submitText={editing ? t('common.save') : t('common.create')}
      />
    </Form>
  );
}
