import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Card, Space, Typography } from '@arco-design/web-react';
import {
  IconCode,
  IconCommand,
  IconFolder,
  IconHistory,
  IconRefresh,
  IconTool,
} from '@arco-design/web-react/icon';
import { PageEmpty, PageError, PageLoading, Status } from '../../../../components';
import FormSection from '../../../../components/patterns/feedback/FormSection';
import { formatDateTime } from '../../../../core/format/dateTime';
import { usePermission } from '../../../../hooks/usePermission';
import { getHostOperationHistory } from './api';
import type { HostOperationHistoryItem, HostRow } from './api';
import {
  historyKindKey,
  historyResultTone,
  inspectionSummaryKey,
} from './hostWorkbench';
import CmdbCommandModal from './CmdbCommandModal';
import CmdbInspectionModal from './CmdbInspectionModal';
import CmdbRecordingModal from './CmdbRecordingModal';
import CmdbScriptRunModal from './CmdbScriptRunModal';
import { requestErrorKey } from './requestErrorKey';
import '../cmdb.css';

interface CmdbHostWorkbenchProps {
  readonly host: HostRow;
  readonly refreshToken?: number;
  readonly canCollect?: boolean;
  readonly onOpenCollect?: () => void;
  readonly onOpenWebshell: () => void;
  readonly onOpenFileManager: () => void;
}

function historyDetailKey(item: HostOperationHistoryItem): string {
  if (item.category === 'inspection') {
    return inspectionSummaryKey({ overallStatus: item.overallStatus || '' });
  }
  return '';
}

interface WorkbenchHistoryListProps {
  readonly items: HostOperationHistoryItem[];
  readonly translateKey: (key: string) => string;
  readonly onOpenInspection: (runId: number | null) => void;
}

function WorkbenchHistoryList({
  items,
  translateKey,
  onOpenInspection,
}: Readonly<WorkbenchHistoryListProps>) {
  const { t } = useTranslation();
  return (
    <div className="ops-divided-list cmdb-workbench-history">
      {items.map((item) => {
        const detailKey = historyDetailKey(item);
        return (
          <div key={item.id} className="ops-divided-list__item">
            <Space direction="vertical" size={4} className="ops-full-width">
              <Space wrap size={8} align="center">
                <Status
                  status={historyResultTone(item.result)}
                  label={t(`business.cmdb.history.result.${item.result}`, {
                    defaultValue: item.result,
                  })}
                  size="small"
                />
                <span className="cmdb-workbench-history__kind">{t(historyKindKey(item))}</span>
                <span className="ops-text-caption">{formatDateTime(item.occurredAt)}</span>
                {item.actor ? (
                  <span className="ops-text-caption">
                    {t('business.cmdb.history.actor', { actor: item.actor })}
                  </span>
                ) : null}
                {item.durationMs !== undefined ? (
                  <span className="ops-text-caption">
                    {t('business.cmdb.history.duration', { duration: item.durationMs })}
                  </span>
                ) : null}
                {item.category === 'command' && item.exitCode !== undefined ? (
                  <span className="ops-text-caption">
                    {t('business.cmdb.history.exitCode', { code: item.exitCode })}
                  </span>
                ) : null}
                {item.truncated ? (
                  <span className="ops-text-caption">{t('business.cmdb.history.truncated')}</span>
                ) : null}
                {detailKey ? <span className="ops-text-caption">{t(detailKey)}</span> : null}
                {item.category === 'inspection' && item.inspectionRunId ? (
                  <>
                    <span className="ops-text-caption">
                      {t('business.cmdb.inspection.counts', {
                        pass: item.passCount || 0,
                        warn: item.warnCount || 0,
                        fail: item.failCount || 0,
                        unknown: item.unknownCount || 0,
                      })}
                    </span>
                    <Button
                      size="mini"
                      onClick={() => onOpenInspection(item.inspectionRunId || null)}
                    >
                      {t('business.cmdb.history.viewInspection')}
                    </Button>
                  </>
                ) : null}
              </Space>
              {item.errorKey ? (
                <span className="ops-text-caption">{translateKey(item.errorKey)}</span>
              ) : null}
              {item.path ? (
                <span className="ops-text-caption">
                  {item.path}
                  {item.targetPath ? ` → ${item.targetPath}` : ''}
                </span>
              ) : null}
            </Space>
          </div>
        );
      })}
    </div>
  );
}

interface WorkbenchActionsProps {
  readonly canCollect: boolean;
  readonly canWebshell: boolean;
  readonly canRecording: boolean;
  readonly canFileRead: boolean;
  readonly canCommand: boolean;
  readonly canRunScripts: boolean;
  readonly canInspect: boolean;
  readonly onOpenCollect: () => void;
  readonly onOpenWebshell: () => void;
  readonly onOpenRecording: () => void;
  readonly onOpenFileManager: () => void;
  readonly onOpenCommand: () => void;
  readonly onOpenScript: () => void;
  readonly onOpenInspection: () => void;
}

function WorkbenchActions({
  canCollect,
  canWebshell,
  canRecording,
  canFileRead,
  canCommand,
  canRunScripts,
  canInspect,
  onOpenCollect,
  onOpenWebshell,
  onOpenRecording,
  onOpenFileManager,
  onOpenCommand,
  onOpenScript,
  onOpenInspection,
}: Readonly<WorkbenchActionsProps>) {
  const { t } = useTranslation();
  return (
    <Space wrap size={8}>
      {canCollect ? (
        <Button icon={<IconCode />} onClick={onOpenCollect}>
          {t('business.cmdb.host.collect')}
        </Button>
      ) : null}
      {canWebshell ? (
        <Button icon={<IconCommand />} onClick={onOpenWebshell}>
          {t('business.cmdb.host.webshell')}
        </Button>
      ) : null}
      {canRecording ? (
        <Button icon={<IconHistory />} onClick={onOpenRecording}>
          {t('business.cmdb.host.recording')}
        </Button>
      ) : null}
      {canFileRead ? (
        <Button icon={<IconFolder />} onClick={onOpenFileManager}>
          {t('business.cmdb.host.fileManager')}
        </Button>
      ) : null}
      {canCommand ? (
        <Button icon={<IconCode />} onClick={onOpenCommand}>
          {t('business.cmdb.host.command')}
        </Button>
      ) : null}
      {canRunScripts ? (
        <Button icon={<IconCode />} onClick={onOpenScript}>
          {t('business.cmdb.script.run.entry')}
        </Button>
      ) : null}
      {canInspect ? (
        <Button icon={<IconTool />} onClick={onOpenInspection}>
          {t('business.cmdb.host.inspect')}
        </Button>
      ) : null}
    </Space>
  );
}

export default function CmdbHostWorkbench({
  host,
  refreshToken = 0,
  canCollect = false,
  onOpenCollect,
  onOpenWebshell,
  onOpenFileManager,
}: Readonly<CmdbHostWorkbenchProps>) {
  const { t } = useTranslation();
  const { hasPerm } = usePermission();
  const [commandVisible, setCommandVisible] = useState(false);
  const [inspectionState, setInspectionState] = useState<{
    visible: boolean;
    runId: number | null;
  }>({ visible: false, runId: null });
  const [historyItems, setHistoryItems] = useState<HostOperationHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<unknown>(null);
  const [historyReload, setHistoryReload] = useState(0);
  const [scriptVisible, setScriptVisible] = useState(false);
  const [recordingVisible, setRecordingVisible] = useState(false);

  const canWebshell = hasPerm('business:cmdb:host:webshell');
  const canRecording = hasPerm('business:cmdb:host:recording');
  const canFileRead = hasPerm('business:cmdb:host:file-read');
  const canCommand = hasPerm('business:cmdb:host:command-exec');
  const canInspect = hasPerm('business:cmdb:host:inspect');
  const canHistory = hasPerm('business:cmdb:host:history');
  const canViewScripts = hasPerm('business:cmdb:script:view');
  const canRunScripts = canViewScripts && (canCommand || canInspect);
  const canCollectHost = canCollect && host.os === 'linux';
  const canAnyAction =
    canCollectHost || canWebshell || canFileRead || canCommand || canInspect;

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  useEffect(() => {
    if (!canHistory || !host.id) {
      return undefined;
    }
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) {
        return;
      }
      setHistoryLoading(true);
      setHistoryError(null);
    });
    void getHostOperationHistory(host.id, { limit: 20 }, controller.signal)
      .then((response) => {
        if (controller.signal.aborted) {
          return;
        }
        setHistoryItems(response.items || []);
        setHistoryLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setHistoryItems([]);
        setHistoryLoading(false);
        setHistoryError(error);
      });
    return () => controller.abort();
  }, [canHistory, host.id, refreshToken, historyReload]);

  const refreshHistory = useCallback(() => {
    setHistoryReload((value) => value + 1);
  }, []);

  const closeCommand = useCallback(() => {
    setCommandVisible(false);
    refreshHistory();
  }, [refreshHistory]);

  const closeInspection = useCallback(() => {
    setInspectionState({ visible: false, runId: null });
    refreshHistory();
  }, [refreshHistory]);

  const closeScript = useCallback(() => {
    setScriptVisible(false);
    refreshHistory();
  }, [refreshHistory]);

  if (!canAnyAction && !canHistory) {
    return null;
  }

  let historyContent;
  if (!canHistory) {
    historyContent = <Alert type="info" content={t('business.cmdb.history.forbidden')} />;
  } else if (historyLoading) {
    historyContent = <PageLoading />;
  } else if (historyError) {
    historyContent = (
      <PageError
        description={translateKey(requestErrorKey(historyError))}
        onRetry={refreshHistory}
      />
    );
  } else if (historyItems.length === 0) {
    historyContent = <PageEmpty description={t('business.cmdb.history.empty')} />;
  } else {
    historyContent = (
      <WorkbenchHistoryList
        items={historyItems}
        translateKey={translateKey}
        onOpenInspection={(runId) => setInspectionState({ visible: true, runId })}
      />
    );
  }

  return (
    <>
      <Card className="page-panel">
        <FormSection
          title={t('business.cmdb.host.workbench')}
          description={t('business.cmdb.host.workbenchDesc')}
        >
          <Space direction="vertical" size={14} className="ops-full-width">
            {canAnyAction ? (
              <WorkbenchActions
                canCollect={canCollectHost}
                canWebshell={canWebshell}
                canRecording={canRecording}
                canFileRead={canFileRead}
                canCommand={canCommand}
                canRunScripts={canRunScripts}
                canInspect={canInspect}
                onOpenCollect={() => onOpenCollect?.()}
                onOpenWebshell={onOpenWebshell}
                onOpenRecording={() => setRecordingVisible(true)}
                onOpenFileManager={onOpenFileManager}
                onOpenCommand={() => setCommandVisible(true)}
                onOpenScript={() => setScriptVisible(true)}
                onOpenInspection={() => setInspectionState({ visible: true, runId: null })}
              />
            ) : null}
            <Space direction="vertical" size={8} className="ops-full-width">
              <Space wrap size={8} align="center" className="cmdb-workbench-history__header">
                <Typography.Text className="form-section__title">
                  {t('business.cmdb.history.title')}
                </Typography.Text>
                {canHistory ? (
                  <Button
                    size="small"
                    icon={<IconRefresh />}
                    loading={historyLoading}
                    onClick={refreshHistory}
                  >
                    {t('business.cmdb.history.refresh')}
                  </Button>
                ) : null}
              </Space>
              {historyContent}
            </Space>
          </Space>
        </FormSection>
      </Card>
      <CmdbCommandModal
        visible={commandVisible}
        host={host}
        onClose={closeCommand}
      />
      <CmdbInspectionModal
        visible={inspectionState.visible}
        host={host}
        runId={inspectionState.runId}
        canRun={canInspect}
        onClose={closeInspection}
      />
      {canRunScripts ? (
        <CmdbScriptRunModal
          visible={scriptVisible}
          host={host}
          canCommand={canCommand}
          canInspect={canInspect}
          onClose={closeScript}
        />
      ) : null}
      <CmdbRecordingModal
        visible={recordingVisible}
        host={host}
        onClose={() => setRecordingVisible(false)}
      />
    </>
  );
}
