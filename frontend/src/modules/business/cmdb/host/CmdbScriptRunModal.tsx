import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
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
  type ScriptParameterDef,
  type ScriptParamValues,
  type ScriptRow,
} from '../script/scriptDsl';
import type { HostRow } from './api';
import CmdbCommandOutput from './CmdbCommandOutput';
import CmdbInspectionRunDetails from './CmdbInspectionRunDetails';
import { requestErrorKey } from './requestErrorKey';
import '../cmdb.css';

interface CmdbScriptRunModalProps {
  readonly visible: boolean;
  readonly host: HostRow;
  readonly canCommand: boolean;
  readonly canInspect: boolean;
  readonly onClose: () => void;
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
        setScripts(
          rows.filter(
            (row) =>
              row.status === 'active' &&
              ((row.kind === 'command' && canCommand) ||
                (row.kind === 'inspection' &&
                  canInspect &&
                  (canCommand || row.builtin))),
          ),
        );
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

  const renderParamField = (def: ScriptParameterDef) => {
    const label = def.label || def.key;
    const value = params[def.key];
    const fieldError = fieldErrors[def.key];
    let control;
    if (def.type === 'enum') {
      control = (
        <Select
          value={typeof value === 'string' && value !== '' ? value : undefined}
          onChange={(next) => updateParam(def.key, String(next || ''))}
          aria-label={label}
          disabled={running}
        >
          {(def.options || []).map((option) => (
            <Select.Option key={option} value={option}>
              {option}
            </Select.Option>
          ))}
        </Select>
      );
    } else if (def.type === 'number') {
      control = (
        <InputNumber
          value={typeof value === 'number' ? value : undefined}
          min={def.min}
          max={def.max}
          onChange={(next) => updateParam(def.key, typeof next === 'number' ? next : undefined)}
          aria-label={label}
          className="ops-full-width"
          disabled={running}
        />
      );
    } else if (def.type === 'boolean') {
      control = (
        <Switch
          checked={Boolean(value)}
          onChange={(checked) => updateParam(def.key, checked)}
          disabled={running}
        />
      );
    } else {
      control = (
        <Input
          value={typeof value === 'string' ? value : ''}
          maxLength={def.maxLength && def.maxLength > 0 ? def.maxLength : undefined}
          onChange={(next) => updateParam(def.key, next)}
          aria-label={label}
          disabled={running}
        />
      );
    }
    return (
      <div key={def.key} className="cmdb-script-run-field">
        <Typography.Text>
          {label}
          {def.required ? <span className="cmdb-script-required"> *</span> : null}
        </Typography.Text>
        {control}
        {def.description ? (
          <Typography.Text type="secondary" className="cmdb-script-run-hint">
            {def.description}
          </Typography.Text>
        ) : null}
        {fieldError ? (
          <Typography.Text type="error" className="cmdb-script-run-hint">
            {translateKey(fieldError)}
          </Typography.Text>
        ) : null}
      </div>
    );
  };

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
          <Space direction="vertical" size={10} className="ops-full-width">
            <Space wrap size={6} align="center">
              <Tag color={scriptKindTone(selectedScript.kind)}>
                {t(scriptKindLabelKey(selectedScript.kind))}
              </Tag>
              <Status
                status={scriptStatusTone(selectedScript.status)}
                label={t(scriptStatusLabelKey(selectedScript.status))}
                size="small"
              />
              {selectedScript.builtin ? (
                <Tag color="gold">{t('business.cmdb.script.source.builtin')}</Tag>
              ) : null}
              <Typography.Text type="secondary">
                {t('business.cmdb.script.timeoutValue', {
                  seconds: selectedScript.timeoutSeconds,
                })}
              </Typography.Text>
              {selectedScript.description ? (
                <Typography.Text type="secondary">
                  {selectedScript.description}
                </Typography.Text>
              ) : null}
            </Space>
            {selectedScript.parameters.length > 0 ? (
              <div className="cmdb-script-run-grid">
                {selectedScript.parameters.map((def) => renderParamField(def))}
              </div>
            ) : (
              <Typography.Text type="secondary">
                {t('business.cmdb.script.run.noParameters')}
              </Typography.Text>
            )}
            {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
            {running ? (
              <Alert type="info" content={t('business.cmdb.script.run.running')} />
            ) : null}
            {commandResult ? (
              <Space direction="vertical" size={10} className="ops-full-width">
                <Space wrap size={8} align="center">
                  <Status
                    status={commandResult.exitCode === 0 ? 'success' : 'error'}
                    label={t('business.cmdb.command.exitCode', {
                      code: commandResult.exitCode,
                    })}
                    size="small"
                  />
                  <Typography.Text type="secondary">
                    {t('business.cmdb.command.duration', {
                      duration: commandResult.durationMs,
                    })}
                  </Typography.Text>
                  <Typography.Text type="secondary">
                    {t('business.cmdb.command.outputBytes', {
                      bytes: commandResult.outputBytes,
                    })}
                  </Typography.Text>
                </Space>
                <CmdbCommandOutput result={commandResult} />
              </Space>
            ) : null}
            {inspectionResult ? (
              <Space direction="vertical" size={8} className="ops-full-width">
                <Typography.Text type="secondary">
                  {t('business.cmdb.inspection.profile', {
                    profile: inspectionResult.profile,
                  })}
                </Typography.Text>
                <CmdbInspectionRunDetails run={inspectionResult} translateKey={translateKey} />
              </Space>
            ) : null}
          </Space>
        ) : null}
      </Space>
    </AppModal>
  );
}
