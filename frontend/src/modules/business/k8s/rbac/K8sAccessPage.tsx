import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useInRouterContext, useSearchParams } from 'react-router-dom';
import { Space, Tabs } from '@arco-design/web-react';
import { GovernanceSummaryBar, PageContainer } from '../../../../components';
import { usePermission } from '../../../../hooks/usePermission';
import BusinessForbiddenNotice from '../../shared/BusinessForbiddenNotice';
import K8sOidcWorkbench from './K8sOidcWorkbench';
import K8sRbacConsole from './K8sRbacConsole';

function K8sAccessPageContent({
  activeTab,
  clusterId,
  onTabChange,
  onClusterChange,
}: {
  readonly activeTab: 'rbac' | 'oidc';
  readonly clusterId: number | undefined;
  readonly onTabChange: (nextTab: 'rbac' | 'oidc') => void;
  readonly onClusterChange: (nextClusterId: number | undefined) => void;
}) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const canViewOidc =
    hasPerm('business:k8s:oidc:view') ||
    hasPerm('business:k8s:oidc:update') ||
    hasPerm('business:k8s:oidc:export');
  return (
    <PageContainer>
      <Space direction="vertical" size={12} className="system-page-template">
        <GovernanceSummaryBar
          title={t('operations.k8s.rbac.menu')}
          description={t('business.k8s.rbac.heroDescription')}
          metrics={[]}
        />
        <Tabs activeTab={activeTab} onChange={(key) => onTabChange(key as 'rbac' | 'oidc')}>
          <Tabs.TabPane key="rbac" title={t('business.k8s.cluster.tab.rbac')}>
            <K8sRbacConsole initialClusterId={clusterId} onClusterChange={onClusterChange} />
          </Tabs.TabPane>
          <Tabs.TabPane key="oidc" title={t('business.k8s.cluster.tab.oidc')}>
            {canViewOidc ? (
              <K8sOidcWorkbench initialClusterId={clusterId} onClusterChange={onClusterChange} />
            ) : (
              <BusinessForbiddenNotice />
            )}
          </Tabs.TabPane>
        </Tabs>
      </Space>
    </PageContainer>
  );
}

function RouterAwareK8sAccessPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') === 'oidc' ? 'oidc' : 'rbac';
  const urlClusterId = Number(searchParams.get('clusterId')) || undefined;

  return (
    <K8sAccessPageContent
      activeTab={urlTab}
      clusterId={urlClusterId}
      onTabChange={(nextTab) => {
        const next = new URLSearchParams(searchParams);
        if (nextTab === 'rbac') next.delete('tab');
        else next.set('tab', nextTab);
        setSearchParams(next, { replace: true });
      }}
      onClusterChange={(nextClusterId) => {
        const next = new URLSearchParams(searchParams);
        if (nextClusterId && nextClusterId > 0) {
          next.set('clusterId', String(nextClusterId));
        } else {
          next.delete('clusterId');
        }
        setSearchParams(next, { replace: true });
      }}
    />
  );
}

export default function K8sAccessPage() {
  const inRouter = useInRouterContext();
  const [fallbackTab, setFallbackTab] = useState<'rbac' | 'oidc'>('rbac');
  const [fallbackClusterId, setFallbackClusterId] = useState<number | undefined>();

  if (inRouter) {
    return <RouterAwareK8sAccessPage />;
  }

  return (
    <K8sAccessPageContent
      activeTab={fallbackTab}
      clusterId={fallbackClusterId}
      onTabChange={setFallbackTab}
      onClusterChange={setFallbackClusterId}
    />
  );
}
