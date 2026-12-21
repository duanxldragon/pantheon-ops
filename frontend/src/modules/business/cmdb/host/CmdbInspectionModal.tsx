import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Space, Typography } from '@arco-design/web-react';
import { AppModal } from '../../../../components';
import { getHostInspectionRun, runHostInspection } from './api';
import type { HostInspectionRun, HostRow } from './api';
import CmdbInspectionRunDetails from './CmdbInspectionRunDetails';
import { requestErrorKey } from './requestErrorKey';
import '../cmdb.css';

interface CmdbInspectionModalProps {
  readonly visible: boolean;
  readonly host: HostRow;
  readonly runId?: number | null;
  readonly canRun: boolean;
  readonly onClose: () => void;
}

export default function CmdbInspectionModal({
  visible,
  host,
  runId,
  canRun,
  onClose,
}: Readonly<CmdbInspectionModalProps>) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [run, setRun] = useState<HostInspectionRun | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const historyMode = Boolean(runId);

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    if (!runId && !canRun) {
      queueMicrotask(() => {
        setLoading(false);
        setRun(null);
        setErrorKey('permission.denied');
      });
      return undefined;
    }
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) {
        return;
      }
      setLoading(true);
      setErrorKey('');
      setRun(null);
    });
    const request = runId
      ? getHostInspectionRun(host.id, runId, controller.signal)
      : runHostInspection(host.id, controller.signal);
    void request
      .then((response) => {
        if (controller.signal.aborted) {
          return;
        }
        setRun(response);
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setRun(null);
        setLoading(false);
        setErrorKey(requestErrorKey(error));
      });
    return () => controller.abort();
  }, [visible, host.id, runId, canRun, reloadToken]);

  const runAgain = useCallback(() => {
    if (historyMode) {
      return;
    }
    setReloadToken((value) => value + 1);
  }, [historyMode]);

  return (
    <AppModal
      visible={visible}
      onCancel={onClose}
      title={t('business.cmdb.inspection.title')}
      size="lg"
      unmountOnExit
      footer={
        <Space>
          {canRun && !historyMode ? (
            <Button loading={loading} onClick={runAgain}>
              {t('business.cmdb.inspection.rerun')}
            </Button>
          ) : null}
          <Button type="primary" onClick={onClose}>
            {t('common.close')}
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <Space wrap size={8} align="center">
          <Typography.Text type="secondary">
            {`${t('business.cmdb.inspection.targetHost')}: ${host.hostname}`}
          </Typography.Text>
          <Typography.Text type="secondary">
            {t('business.cmdb.inspection.profile', { profile: 'linux-baseline-v1' })}
          </Typography.Text>
        </Space>
        {loading ? <Alert type="info" content={t('business.cmdb.inspection.running')} /> : null}
        {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
        {run ? <CmdbInspectionRunDetails run={run} translateKey={translateKey} /> : null}
      </Space>
    </AppModal>
  );
}
