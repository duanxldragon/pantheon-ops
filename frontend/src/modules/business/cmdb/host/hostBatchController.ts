import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isRequestError } from '../../../../api/request';
import { BATCH_MAX_HOSTS, type BatchHostTarget } from './hostBatch';

interface BatchResultRow {
  hostId: number;
}

export interface BatchRunResponse<TResult extends BatchResultRow> {
  requested: number;
  succeeded: number;
  failed: number;
  results: TResult[];
}

interface BatchModalControllerOptions<TResult extends BatchResultRow> {
  visible: boolean;
  hosts: BatchHostTarget[];
  onClose: () => void;
  prepare?: () => string | null;
  execute: (hostIds: number[], signal: AbortSignal) => Promise<BatchRunResponse<TResult>>;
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

export function useBatchModalController<TResult extends BatchResultRow>({
  visible,
  hosts,
  onClose,
  prepare,
  execute,
}: Readonly<BatchModalControllerOptions<TResult>>) {
  const { t } = useTranslation();
  const [running, setRunning] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const [result, setResult] = useState<BatchRunResponse<TResult> | null>(null);
  const [selectedHostId, setSelectedHostId] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hostKey = hosts.map((host) => host.id).join(',');
  const hostLimitExceeded = hosts.length > BATCH_MAX_HOSTS;

  const translateKey = useCallback(
    (key: string) => (key ? t(key, { defaultValue: t('request.failed') }) : ''),
    [t],
  );
  const hostNameById = useMemo(
    () => new Map(hosts.map((host) => [host.id, host.hostname])),
    [hosts],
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
      setRunning(false);
      setErrorKey('');
      setResult(null);
      setSelectedHostId(null);
    });
    return () => {
      active = false;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [visible, hostKey]);

  const handleClose = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    onClose();
  }, [onClose]);

  const handleRun = useCallback(async () => {
    if (running) {
      return;
    }
    if (hosts.length === 0) {
      setErrorKey('business.cmdb.batch.hostsRequired');
      return;
    }
    if (hosts.length > BATCH_MAX_HOSTS) {
      setErrorKey('business.cmdb.batch.tooManyHosts');
      return;
    }
    const prepareError = prepare?.();
    if (prepareError) {
      setErrorKey(prepareError);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setErrorKey('');
    setResult(null);
    setSelectedHostId(null);
    try {
      const response = await execute(
        hosts.map((host) => host.id),
        controller.signal,
      );
      if (controller.signal.aborted) {
        return;
      }
      setResult(response);
      setSelectedHostId(response.results[0]?.hostId ?? null);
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
  }, [execute, hosts, prepare, running]);

  const selectedResult = useMemo(
    () => result?.results.find((item) => item.hostId === selectedHostId) ?? null,
    [result, selectedHostId],
  );

  return {
    running,
    errorKey,
    result,
    selectedHostId,
    setSelectedHostId,
    hostLimitExceeded,
    translateKey,
    hostNameById,
    selectedResult,
    hostKey,
    handleClose,
    handleRun,
  };
}
