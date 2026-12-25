import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Select,
  Space,
  Tag,
  Typography,
} from '@arco-design/web-react';
import { AppModal, Status } from '../../../../components';
import {
  getScriptList,
  runHostScriptCommand,
  runHostScriptInspection,
  type ScriptCommandRunResponse,
  type ScriptInspectionRunResponse,
} from '../script/api';
import {
  buildDefaultScriptParams,
  collectScriptRunParams,
  scriptKindLabelKey,
  scriptKindTone,
  scriptStatusLabelKey,
  scriptStatusTone,
  validateScriptParamValues,
  type ScriptKind,
  type ScriptParamValues,
  type ScriptRow,
} from '../script/scriptDsl';
import type { HostRow } from './api';
import CmdbCommandOutput from './CmdbCommandOutput';
import CmdbInspectionRunDetails from './CmdbInspectionRunDetails';
import CmdbScriptParamFields from '../script/CmdbScriptParamFields';
import { requestErrorKey } from './requestErrorKey';
import '../cmdb.css';

interface CmdbScriptRunModalProps {
  readonly visible: boolean;
  readonly host: HostRow;
  readonly canCommand: boolean;
  readonly canInspect: boolean;
  readonly onClose: () => void;
}

function filterRunnableScripts(
  rows: ScriptRow[],
  canCommand: boolean,
  canInspect: boolean,
): ScriptRow[] {
  return rows.filter((row) => {
    if (row.status !== 'active') {
      return false;
    }
    if (row.kind === 'command') {
      return canCommand;
    }
    return row.kind === 'inspection' && canInspect && (canCommand || row.builtin);
  });
}

interface ScriptRunResultProps {
  readonly commandResult: ScriptCommandRunResponse | null;
  readonly inspectionResult: ScriptInspectionRunResponse | null;
  readonly translateKey: (key: string) => string;
}

function ScriptRunResult({
  commandResult,
  inspectionResult,
  translateKey,
}: Readonly<ScriptRunResultProps>) {
  const { t } = useTranslation();
  if (commandResult) {
    return (
      <Space direction="vertical" size={10} className="ops-full-width">
        <Space wrap size={8} align="center">
          <Status
            status={commandResult.exitCode === 0 ? 'success' : 'error'}
            label={t('business.cmdb.command.exitCode', { code: commandResult.exitCode })}
            size="small"
          />
          <Typography.Text type="secondary">
            {t('business.cmdb.command.duration', { duration: commandResult.durationMs })}
          </Typography.Text>
          <Typography.Text type="secondary">
            {t('business.cmdb.command.outputBytes', { bytes: commandResult.outputBytes })}
          </Typography.Text>
        </Space>
        <CmdbCommandOutput result={commandResult} />
      </Space>
    );
  }
  if (inspectionResult) {
    return (
      <Space direction="vertical" size={8} className="ops-full-width">
        <Typography.Text type="secondary">
          {t('business.cmdb.inspection.profile', { profile: inspectionResult.profile })}
        </Typography.Text>
        <CmdbInspectionRunDetails run={inspectionResult} translateKey={translateKey} />
      </Space>
    );
  }
  return null;
}

interface ScriptRunDetailsProps {
  readonly script: ScriptRow;
  readonly params: ScriptParamValues;
  readonly fieldErrors: Record<string, string>;
  readonly running: boolean;
  readonly errorKey: string;
  readonly commandResult: ScriptCommandRunResponse | null;
  readonly inspectionResult: ScriptInspectionRunResponse | null;
  readonly translateKey: (key: string) => string;
  readonly onParamChange: (key: string, value: ScriptParamValues[string]) => void;
}

function ScriptRunDetails({
  script,
  params,
  fieldErrors,
  running,
  errorKey,
  commandResult,
  inspectionResult,
  translateKey,
  onParamChange,
}: Readonly<ScriptRunDetailsProps>) {
  const { t } = useTranslation();
  return (
    <Space direction="vertical" size={10} className="ops-full-width">
      <Space wrap size={6} align="center">
        <Tag color={scriptKindTone(script.kind)}>{t(scriptKindLabelKey(script.kind))}</Tag>
        <Status
          status={scriptStatusTone(script.status)}
          label={t(scriptStatusLabelKey(script.status))}
          size="small"
        />
        {script.builtin ? <Tag color="gold">{t('business.cmdb.script.source.builtin')}</Tag> : null}
        <Typography.Text type="secondary">
          {t('business.cmdb.script.timeoutValue', { seconds: script.timeoutSeconds })}
        </Typography.Text>
        {script.description ? (
          <Typography.Text type="secondary">{script.description}</Typography.Text>
        ) : null}
      </Space>
      {script.parameters.length > 0 ? (
        <div className="cmdb-script-run-grid">
          <CmdbScriptParamFields
            parameters={script.parameters}
            values={params}
            fieldErrors={fieldErrors}
            disabled={running}
            onChange={onParamChange}
            translateKey={translateKey}
          />
        </div>
      ) : (
        <Typography.Text type="secondary">
          {t('business.cmdb.script.run.noParameters')}
        </Typography.Text>
      )}
      {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
      {running ? <Alert type="info" content={t('business.cmdb.script.run.running')} /> : null}
      <ScriptRunResult
        commandResult={commandResult}
        inspectionResult={inspectionResult}
        translateKey={translateKey}
      />
    </Space>
  );
}

export default function CmdbScriptRunModal({
  visible,
  host,
  canCommand,
  canInspect,
  onClose,
}: Readonly<CmdbScriptRunModalProps>) {
  const { t } = useTranslation();
  const [scripts, setScripts] = useState<ScriptRow[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedId, setSelectedId] = useState<number | undefined>(undefined);
  const [params, setParams] = useState<ScriptParamValues>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [commandResult, setCommandResult] = useState<ScriptCommandRunResponse | null>(null);
  const [inspectionResult, setInspectionResult] = useState<ScriptInspectionRunResponse | null>(
    null,
  );
  const abortRef = useRef<AbortController | null>(null);

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  useEffect(() => {
    if (!visible) {
      return undefined;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) {
        return;
      }
      setScripts([]);
      setListLoading(true);
      setListError('');
      setSelectedId(undefined);
      setParams({});
      setFieldErrors({});
      setRunning(false);
      setErrorKey('');
      setCommandResult(null);
      setInspectionResult(null);
    });
    if (!canCommand && !canInspect) {
      queueMicrotask(() => {
        if (controller.signal.aborted) {
          return;
        }
        setListLoading(false);
        setListError('permission.denied');
      });
      return () => controller.abort();
    }
    void getScriptList({ status: 'active' }, controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) {
          return;
        }
        setScripts(filterRunnableScripts(rows, canCommand, canInspect));
        setListLoading(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) {
          return;
        }
        setScripts([]);
        setListError(requestErrorKey(error));
        setListLoading(false);
      });
    return () => controller.abort();
  }, [visible, host.id, canCommand, canInspect, reloadToken]);

  useEffect(() => {
    if (!visible) {
      abortRef.current?.abort();
      abortRef.current = null;
    }
  }, [visible]);

  const selectedScript = useMemo(
    () => scripts.find((item) => item.id === selectedId) || null,
    [scripts, selectedId],
  );

  const groupedScripts = useMemo(() => {
    const groups: Array<{ kind: ScriptKind; items: ScriptRow[] }> = [
      { kind: 'command', items: [] },
      { kind: 'inspection', items: [] },
    ];
    for (const item of scripts) {
      const group = groups.find((candidate) => candidate.kind === item.kind);
      if (group) {
        group.items.push(item);
      }
    }
    return groups.filter((group) => group.items.length > 0);
  }, [scripts]);

  const handleSelect = useCallback(
    (value: number) => {
      if (running) {
        return;
      }
      abortRef.current?.abort();
      abortRef.current = null;
      const next = scripts.find((item) => item.id === value) || null;
      setSelectedId(next?.id);
      setParams(next ? buildDefaultScriptParams(next.parameters) : {});
      setFieldErrors({});
      setErrorKey('');
      setCommandResult(null);
      setInspectionResult(null);
    },
    [running, scripts],
  );

  const updateParam = useCallback((key: string, value: ScriptParamValues[string]) => {
    setParams((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => {
      if (!current[key]) {
        return current;
      }
      const next = { ...current };
      delete next[key];
      return next;
    });
  }, []);

  const handleClose = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    onClose();
  }, [onClose]);

  const handleRun = useCallback(async () => {
    if (!selectedScript || running) {
      return;
    }
    const errors = validateScriptParamValues(selectedScript.parameters, params);
    setFieldErrors(errors);
    const firstError = Object.values(errors)[0];
    if (firstError) {
      setErrorKey(firstError);
      return;
    }
    const payload = collectScriptRunParams(selectedScript.parameters, params);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setErrorKey('');
    setCommandResult(null);
    setInspectionResult(null);
    try {
      if (selectedScript.kind === 'command') {
        const result = await runHostScriptCommand(
          host.id,
          selectedScript.id,
          payload,
          controller.signal,
        );
        if (!controller.signal.aborted && abortRef.current === controller) {
          setCommandResult(result);
        }
      } else {
        const result = await runHostScriptInspection(
          host.id,
          selectedScript.id,
          payload,
          controller.signal,
        );
        if (!controller.signal.aborted && abortRef.current === controller) {
          setInspectionResult(result);
        }
      }
    } catch (error) {
      if (!controller.signal.aborted && abortRef.current === controller) {
        setErrorKey(requestErrorKey(error));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setRunning(false);
      }
    }
  }, [host.id, params, running, selectedScript]);


  return (
    <AppModal
      visible={visible}
      onCancel={handleClose}
      title={t('business.cmdb.script.run.title')}
      size="lg"
      unmountOnExit
      footer={
        <Space>
          <Button onClick={handleClose}>{t('common.close')}</Button>
          <Button
            type="primary"
            loading={running}
            disabled={running || listLoading || !selectedScript}
            onClick={() => void handleRun()}
          >
            {t('business.cmdb.script.run.execute')}
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <Typography.Text type="secondary">
          {`${t('business.cmdb.script.run.targetHost')}: ${host.hostname}`}
        </Typography.Text>
        <Alert type="warning" content={t('business.cmdb.script.run.warning')} />
        {listLoading ? (
          <Alert type="info" content={t('business.cmdb.script.run.loadingList')} />
        ) : null}
        {!listLoading && listError ? (
          <Space direction="vertical" size={8} className="ops-full-width">
            <Alert type="error" content={translateKey(listError)} />
            {listError !== 'permission.denied' ? (
              <Button size="small" onClick={() => setReloadToken((value) => value + 1)}>
                {t('business.cmdb.script.run.retry')}
              </Button>
            ) : null}
          </Space>
        ) : null}
        {!listLoading && !listError && scripts.length === 0 ? (
          <Alert type="info" content={t('business.cmdb.script.run.noScripts')} />
        ) : null}
        {!listLoading && !listError && scripts.length > 0 ? (
          <div className="cmdb-script-run-field">
            <Typography.Text>{t('business.cmdb.script.run.selectLabel')}</Typography.Text>
            <Select
              value={selectedId}
              placeholder={t('business.cmdb.script.run.selectPlaceholder')}
              aria-label={t('business.cmdb.script.run.selectLabel')}
              disabled={running}
              onChange={(value) => handleSelect(Number(value))}
            >
              {groupedScripts.map((group) => (
                <Select.OptGroup
                  key={group.kind}
                  label={t(scriptKindLabelKey(group.kind))}
                >
                  {group.items.map((item) => (
                    <Select.Option key={item.id} value={item.id}>
                      {`${item.name} (${item.key})`}
                    </Select.Option>
                  ))}
                </Select.OptGroup>
              ))}
            </Select>
          </div>
        ) : null}
        {selectedScript ? (
          <ScriptRunDetails
            script={selectedScript}
            params={params}
            fieldErrors={fieldErrors}
            running={running}
            errorKey={errorKey}
            commandResult={commandResult}
            inspectionResult={inspectionResult}
            translateKey={translateKey}
            onParamChange={updateParam}
          />
        ) : null}
      </Space>
    </AppModal>
  );
}
