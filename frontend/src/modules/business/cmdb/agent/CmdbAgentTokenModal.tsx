import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Input, Message, Space, Typography } from '@arco-design/web-react';
import { IconCopy } from '@arco-design/web-react/icon';
import { AppModal } from '../../../../components';
import { AGENT_REPORT_ENDPOINT, AGENT_REPORT_SAMPLE_PAYLOAD } from './api';
import '../cmdb.css';

export type AgentTokenModalMode = 'created' | 'rotated' | 'guide';

interface CmdbAgentTokenModalProps {
  readonly visible: boolean;
  readonly mode: AgentTokenModalMode;
  readonly agentName: string;
  readonly token: string;
  readonly tokenHint: string;
  readonly onClose: () => void;
}

function titleKey(mode: AgentTokenModalMode): string {
  if (mode === 'created') {
    return 'business.cmdb.agent.token.titleCreate';
  }
  if (mode === 'rotated') {
    return 'business.cmdb.agent.token.titleRotate';
  }
  return 'business.cmdb.agent.token.titleGuide';
}

export default function CmdbAgentTokenModal({
  visible,
  mode,
  agentName,
  token,
  tokenHint,
  onClose,
}: Readonly<CmdbAgentTokenModalProps>) {
  const { t } = useTranslation();
  const hasToken = Boolean(token);

  const copyToken = useCallback(
    async (value: string) => {
      try {
        if (!navigator.clipboard?.writeText) {
          throw new Error('clipboard unavailable');
        }
        await navigator.clipboard.writeText(value);
        Message.success(t('business.cmdb.agent.token.copied'));
      } catch {
        Message.error(t('business.cmdb.agent.token.copyFailed'));
      }
    },
    [t],
  );

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={t(titleKey(mode))}
      size="lg"
      unmountOnExit
      footer={<Button onClick={onClose}>{t('common.close')}</Button>}
    >
      <Space direction="vertical" size={12} className="cmdb-agent-token">
        <Alert
          type={hasToken ? 'warning' : 'info'}
          content={t(
            hasToken
              ? 'business.cmdb.agent.token.warningOnce'
              : 'business.cmdb.agent.token.guideWarning',
          )}
        />
        <Space size={8} wrap>
          {agentName ? (
            <Typography.Text>{`${t('business.cmdb.agent.token.agentLabel')}: ${agentName}`}</Typography.Text>
          ) : null}
          {tokenHint ? (
            <Typography.Text>{`${t('business.cmdb.agent.token.hintLabel')}: ${tokenHint}`}</Typography.Text>
          ) : null}
        </Space>
        {hasToken ? (
          <div className="cmdb-agent-token__secret">
            <Typography.Text className="cmdb-agent-token__label">
              {t('business.cmdb.agent.token.tokenLabel')}
            </Typography.Text>
            <div className="cmdb-agent-token__copy-row">
              <Input
                readOnly
                value={token}
                aria-label={t('business.cmdb.agent.token.tokenLabel')}
                className="cmdb-agent-token__input"
              />
              <Button type="primary" icon={<IconCopy />} onClick={() => void copyToken(token)}>
                {t('business.cmdb.agent.token.copy')}
              </Button>
            </div>
          </div>
        ) : null}
        <section className="cmdb-agent-token__section">
          <Typography.Text className="cmdb-agent-token__label">
            {t('business.cmdb.agent.token.endpointTitle')}
          </Typography.Text>
          <Typography.Paragraph copyable={{ text: AGENT_REPORT_ENDPOINT }} code>
            {AGENT_REPORT_ENDPOINT}
          </Typography.Paragraph>
        </section>
        <section className="cmdb-agent-token__section">
          <Typography.Text className="cmdb-agent-token__label">
            {t('business.cmdb.agent.token.authTitle')}
          </Typography.Text>
          <Typography.Paragraph code>{'Authorization: Bearer <token>'}</Typography.Paragraph>
          <Typography.Paragraph code>
            {'Cookie: pantheon_csrf_token=<nonce>; X-CSRF-Token: <nonce>'}
          </Typography.Paragraph>
          <Typography.Text type="secondary">
            {t('business.cmdb.agent.token.authBearer')}
          </Typography.Text>
          <br />
          <Typography.Text type="secondary">
            {t('business.cmdb.agent.token.authCsrf')}
          </Typography.Text>
          <br />
          <Typography.Text type="secondary">
            {t('business.cmdb.agent.token.authNote')}
          </Typography.Text>
        </section>
        <section className="cmdb-agent-token__section">
          <Typography.Text className="cmdb-agent-token__label">
            {t('business.cmdb.agent.token.payloadTitle')}
          </Typography.Text>
          <Typography.Paragraph copyable={{ text: AGENT_REPORT_SAMPLE_PAYLOAD }}>
            <pre className="cmdb-agent-token__sample">{AGENT_REPORT_SAMPLE_PAYLOAD}</pre>
          </Typography.Paragraph>
          <Typography.Text type="secondary">
            {t('business.cmdb.agent.token.payloadNote')}
          </Typography.Text>
        </section>
      </Space>
    </AppModal>
  );
}
