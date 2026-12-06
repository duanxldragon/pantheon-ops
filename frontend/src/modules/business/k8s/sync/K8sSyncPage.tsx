import { useTranslation } from 'react-i18next';
import { Space } from '@arco-design/web-react';
import { GovernanceSummaryBar, PageContainer } from '../../../../components';
import K8sSyncCenter from './K8sSyncCenter';

export default function K8sSyncPage() {
  const { t } = useTranslation();

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          eyebrow={t('business.k8s.menu')}
          title={t('operations.k8s.sync.menu')}
          description={t('business.k8s.sync.pageSubtitle', {
            defaultValue: t('business.k8s.cluster.tab.sync'),
          })}
          metrics={[]}
        />
        <K8sSyncCenter />
      </Space>
    </PageContainer>
  );
}
