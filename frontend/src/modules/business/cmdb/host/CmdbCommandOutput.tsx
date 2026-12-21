import { useTranslation } from 'react-i18next';
import { Alert, Space, Typography } from '@arco-design/web-react';

interface CommandOutputLike {
  readonly stdout: string;
  readonly stderr: string;
  readonly truncated?: boolean;
}

export default function CmdbCommandOutput({ result }: Readonly<{ result: CommandOutputLike }>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={10} className="ops-full-width">
      {result.truncated ? (
        <Alert type="warning" content={t('business.cmdb.command.truncated')} />
      ) : null}
      <div>
        <Typography.Text type="secondary">{t('business.cmdb.command.stdout')}</Typography.Text>
        <pre className="cmdb-command-output">
          {result.stdout || t('business.cmdb.command.emptyOutput')}
        </pre>
      </div>
      {result.stderr ? (
        <div>
          <Typography.Text type="secondary">{t('business.cmdb.command.stderr')}</Typography.Text>
          <pre className="cmdb-command-output">{result.stderr}</pre>
        </div>
      ) : null}
    </Space>
  );
}
