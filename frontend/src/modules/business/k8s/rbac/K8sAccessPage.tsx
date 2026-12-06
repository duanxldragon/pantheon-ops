import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Space, Tabs } from '@arco-design/web-react';
import { GovernanceSummaryBar, PageContainer } from '../../../../components';
import K8sOidcWorkbench from './K8sOidcWorkbench';
import K8sRbacConsole from './K8sRbacConsole';

export default function K8sAccessPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<'rbac' | 'oidc'>('rbac');

  return (
    <PageContainer>
      <Space direction="vertical" size={16} className="system-page-template">
        <GovernanceSummaryBar
          eyebrow={t('business.k8s.menu')}
          title={t('operations.k8s.rbac.menu')}
          description={t('business.k8s.rbac.pageSubtitle', {
            defaultValue: t('business.k8s.cluster.tab.rbac'),
          })}
          metrics={[]}
        />
        <Tabs activeTab={activeTab} onChange={(key) => setActiveTab(key as 'rbac' | 'oidc')}>
          <Tabs.TabPane key="rbac" title={t('business.k8s.cluster.tab.rbac')}>
            <K8sRbacConsole />
          </Tabs.TabPane>
          <Tabs.TabPane key="oidc" title={t('business.k8s.cluster.tab.oidc')}>
            <K8sOidcWorkbench />
          </Tabs.TabPane>
        </Tabs>
      </Space>
    </PageContainer>
  );
}
