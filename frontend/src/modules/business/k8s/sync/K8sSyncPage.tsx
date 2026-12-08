import { useTranslation } from 'react-i18next';
import { Space } from '@arco-design/web-react';
import { GovernanceSummaryBar, PageContainer } from '../../../../components';
import K8sSyncCenter from './K8sSyncCenter';

export default function K8sSyncPage() {
  const { t } = useTranslation();

  return (
    <PageContainer>
      <Space direction="vertical" size={12} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.k8s.sync.menu')}
          metrics={[]}
        />
        <K8sSyncCenter />
      </Space>
    </PageContainer>
  );
}
