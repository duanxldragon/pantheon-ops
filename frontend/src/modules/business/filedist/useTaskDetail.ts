import { useCallback, useEffect, useState } from 'react';
import { isForbiddenRequestError } from '../../../api/request';
import { isMissingDetail } from '../shared/detailRequestError';
import { getTaskDetail, getTaskEvents, getTaskTargets } from './api';
import type { DistributionEventRow, DistributionTargetRow, TaskDetailResponse } from './api';
import { isTaskActive } from './taskState';

interface DetailState {
  taskId: number;
  task: TaskDetailResponse | null;
  targets: DistributionTargetRow[];
  events: DistributionEventRow[];
  loading: boolean;
  error: unknown;
  refreshError: unknown;
}

const initialState = (taskId: number): DetailState => ({
  taskId,
  task: null,
  targets: [],
  events: [],
  loading: true,
  error: null,
  refreshError: null,
});

export function useTaskDetail(taskId: number) {
  const [state, setState] = useState<DetailState>(() => initialState(taskId));
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async (background = false) => {
      if (!Number.isSafeInteger(taskId) || taskId <= 0) {
        setState({
          ...initialState(taskId),
          loading: false,
          error: new Error('business.filedist.taskMissing'),
        });
        return;
      }
      if (!background)
        setState((previous) =>
          Object.is(previous.taskId, taskId)
            ? { ...previous, loading: !previous.task, error: null, refreshError: null }
            : initialState(taskId),
        );
      let active = true;
      let loadedTask = false;
      try {
        const task = await getTaskDetail(taskId, controller.signal);
        if (controller.signal.aborted) return;
        loadedTask = true;
        const [targets, events] = await Promise.allSettled([
          getTaskTargets(taskId, controller.signal),
          getTaskEvents(taskId, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        if (targets.status === 'rejected') throw targets.reason;
        if (events.status === 'rejected') throw events.reason;
        active = isTaskActive(task.status);
        setState({
          taskId,
          task,
          targets: targets.value.items || [],
          events: events.value || [],
          loading: false,
          error: null,
          refreshError: null,
        });
      } catch (error) {
        if (controller.signal.aborted) return;
        const terminal = !loadedTask && (isMissingDetail(error) || isForbiddenRequestError(error));
        if (terminal) active = false;
        setState((previous) =>
          !terminal && Object.is(previous.taskId, taskId) && previous.task
            ? { ...previous, loading: false, refreshError: error }
            : { ...initialState(taskId), loading: false, error },
        );
      }
      // Wait until this request settles before starting the five-second timer.
      if (!controller.signal.aborted && active) timer = setTimeout(() => void load(true), 5000);
    };
    timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [taskId, revision]);

  return { ...(Object.is(state.taskId, taskId) ? state : initialState(taskId)), refresh };
}
