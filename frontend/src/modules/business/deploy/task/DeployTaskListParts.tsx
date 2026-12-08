import type { ReactNode } from 'react';
import { Form, Input, Select, Typography } from '@arco-design/web-react';
import type { FormInstance } from '@arco-design/web-react/es/Form';
import type { TFunction } from 'i18next';
import { AppModal, PageEmpty, PageError, PageLoading, SubmitBar } from '../../../../components';
import type {
  DeployCredentialRow,
  DeployTaskRow,
  StartDeployTaskPayload,
} from '../api';

export interface AsyncContentStateProps {
  readonly loading: boolean;
  readonly error: unknown;
  readonly empty: boolean;
  readonly emptyText: string;
  readonly failedText: string;
  readonly onRetry: () => void;
  readonly children: ReactNode;
}

export function AsyncContentState({
  loading,
  error,
  empty,
  emptyText,
  failedText,
  onRetry,
  children,
}: AsyncContentStateProps) {
  if (loading) {
    return <PageLoading />;
  }
  if (error) {
    return <PageError description={failedText} onRetry={onRetry} />;
  }
  if (empty) {
    return <PageEmpty description={emptyText} />;
  }
  return <>{children}</>;
}

export interface DeployTaskStartModalProps {
  t: TFunction;
  visible: boolean;
  form: FormInstance<StartDeployTaskPayload>;
  task: DeployTaskRow | null;
  credentials: DeployCredentialRow[];
  submitting: boolean;
  onClose: () => void;
  onCancel: () => void;
  onSubmit: () => void;
}

export function DeployTaskStartModal({
  t,
  visible,
  form,
  task,
  credentials,
  submitting,
  onClose,
  onCancel,
  onSubmit,
}: Readonly<DeployTaskStartModalProps>) {
  return (
    <AppModal
      title={t('business.deploy.task.startSshTitle')}
      visible={visible}
      footer={null}
      onCancel={onClose}
    >
      <Form form={form} layout="vertical">
        <Typography.Paragraph type="secondary" className="ops-mb-md">
          {t('business.deploy.task.startSshHint')}
        </Typography.Paragraph>
        {task?.templateParams && Object.keys(task.templateParams).length > 0 ? (
          <Typography.Paragraph type="secondary" className="ops-mb-md">
            {t('business.deploy.task.startSshTemplateHint')}
          </Typography.Paragraph>
        ) : null}
        <Form.Item
          field="credentialRefId"
          label={t('business.deploy.task.credentialRefId')}
          rules={[{ required: true, message: t('business.deploy.task.credentialRefIdRequired') }]}
        >
          <Select placeholder={t('business.deploy.task.credentialRefIdPlaceholder')}>
            {credentials.map((item) => (
              <Select.Option key={item.id} value={item.id}>
                {item.name}（{item.username} ·{' '}
                {item.authMode === 'private_key'
                  ? t('business.deploy.task.authMode.privateKey')
                  : t('business.deploy.task.authMode.password')}
                ）
              </Select.Option>
            ))}
          </Select>
        </Form.Item>
        <Form.Item
          field="hostFingerprint"
          label={t('business.deploy.task.hostFingerprint')}
          extra={t('business.deploy.workbench.hostKeyAutoPinNotice')}
        >
          <Input placeholder={t('business.deploy.task.hostFingerprintPlaceholder')} />
        </Form.Item>
        <SubmitBar loading={submitting} onCancel={onCancel} onSubmit={onSubmit} />
      </Form>
    </AppModal>
  );
}
