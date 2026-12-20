import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Input, InputNumber, Space, Typography } from '@arco-design/web-react';
import { AppModal, Status } from '../../../../components';
import { isRequestError } from '../../../../api/request';
import { executeHostCommand } from './api';
import type { HostCommandResponse, HostRow } from './api';
import '../cmdb.css';

interface CmdbCommandModalProps {
  readonly visible: boolean;
  readonly host: HostRow;
  readonly onClose: () => void;
}

function errorKeyOf(error: unknown): string {
  if (isRequestError(error)) {
    return error.messageKey || error.message || 'request.failed';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'request.failed';
}

export default function CmdbCommandModal({
  visible,
  host,
  onClose,
}: Readonly<CmdbCommandModalProps>) {
  const { t } = useTranslation();
  const [command, setCommand] = useState('');
  const [timeoutSeconds, setTimeoutSeconds] = useState(30);
  const [running, setRunning] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [result, setResult] = useState<HostCommandResponse | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );

  useEffect(() => {
    if (!visible) {
      abortRef.current?.abort();
      abortRef.current = null;
      return undefined;
    }
    let active = true;
    queueMicrotask(() => {
      if (!active) {
        return;
      }
      setCommand('');
      setTimeoutSeconds(30);
      setRunning(false);
      setErrorKey('');
      setResult(null);
    });
    return () => {
      active = false;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [visible, host.id]);

  const handleClose = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    onClose();
  }, [onClose]);

  const handleExecute = useCallback(async () => {
    if (running) {
      return;
    }
    const text = command.trim();
    if (!text) {
      setErrorKey('business.cmdb.command.required');
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setErrorKey('');
    setResult(null);
    try {
      const response = await executeHostCommand(
        host.id,
        { command: text, timeoutSeconds },
        controller.signal,
      );
      if (controller.signal.aborted) {
        return;
      }
      setResult(response);
    } catch (error) {
      if (!controller.signal.aborted) {
        setErrorKey(errorKeyOf(error));
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setRunning(false);
      }
    }
  }, [command, host.id, running, timeoutSeconds]);

  return (
    <AppModal
      visible={visible}
      onCancel={handleClose}
      title={t('business.cmdb.host.command')}
      size="lg"
      unmountOnExit
      footer={
        <Space>
          <Button onClick={handleClose}>{t('common.close')}</Button>
          <Button
            type="primary"
            loading={running}
            disabled={running || !command.trim()}
            onClick={() => void handleExecute()}
          >
            {t('business.cmdb.command.run')}
          </Button>
        </Space>
      }
    >
      <Space direction="vertical" size={12} className="ops-full-width">
        <Space wrap size={8} align="center">
          <Typography.Text type="secondary">
            {`${t('business.cmdb.command.targetHost')}: ${host.hostname}`}
          </Typography.Text>
        </Space>
        <Alert type="warning" content={t('business.cmdb.command.warning')} />
        <Space direction="vertical" size={6} className="ops-full-width">
          <Typography.Text>{t('business.cmdb.command.inputLabel')}</Typography.Text>
          <Input.TextArea
            value={command}
            onChange={(value) => setCommand(value)}
            placeholder={t('business.cmdb.command.inputPlaceholder')}
            autoSize={{ minRows: 3, maxRows: 8 }}
            disabled={running}
            aria-label={t('business.cmdb.command.inputLabel')}
          />
        </Space>
        <Space wrap size={12} align="center">
          <Typography.Text>{t('business.cmdb.command.timeout')}</Typography.Text>
          <InputNumber
            min={1}
            max={300}
            step={1}
            precision={0}
            value={timeoutSeconds}
            aria-label={t('business.cmdb.command.timeout')}
            onChange={(value) =>
              setTimeoutSeconds(
                typeof value === 'number' && Number.isFinite(value)
                  ? Math.min(300, Math.max(1, Math.round(value)))
                  : 30,
              )
            }
            disabled={running}
          />
          <Typography.Text type="secondary">
            {t('business.cmdb.command.timeoutHint')}
          </Typography.Text>
        </Space>
        {errorKey ? <Alert type="error" content={translateKey(errorKey)} /> : null}
        {running ? <Alert type="info" content={t('business.cmdb.command.running')} /> : null}
        {result ? (
          <Space direction="vertical" size={10} className="ops-full-width">
            <Space wrap size={8} align="center">
              <Status
                status={result.exitCode === 0 ? 'success' : 'error'}
                label={t('business.cmdb.command.exitCode', { code: result.exitCode })}
                size="small"
              />
              <Typography.Text type="secondary">
                {t('business.cmdb.command.duration', { duration: result.durationMs })}
              </Typography.Text>
              <Typography.Text type="secondary">
                {t('business.cmdb.command.outputBytes', { bytes: result.outputBytes })}
              </Typography.Text>
            </Space>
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
        ) : null}
      </Space>
    </AppModal>
  );
}
