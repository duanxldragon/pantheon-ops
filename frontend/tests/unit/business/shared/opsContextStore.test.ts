import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearOpsContext,
  getOpsContext,
  parseOpsContextFromQuery,
  resolveOpsContext,
  setOpsContext,
  useOpsContext,
} from '../../../../src/modules/business/shared/opsContextStore';

describe('opsContextStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearOpsContext();
  });

  it('persists businessScopeId, clusterId and namespace to localStorage', () => {
    setOpsContext({ businessScopeId: 3, clusterId: 12, namespace: 'prod-app' });
    expect(getOpsContext()).toEqual({
      businessScopeId: 3,
      clusterId: 12,
      namespace: 'prod-app',
    });
    const raw = window.localStorage.getItem('pantheon.ops.context.v1');
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!)).toEqual({
      businessScopeId: 3,
      clusterId: 12,
      namespace: 'prod-app',
    });
  });

  it('clears namespace automatically when clusterId changes without explicit namespace', () => {
    setOpsContext({ clusterId: 1, namespace: 'payments' });
    setOpsContext({ clusterId: 2 });
    expect(getOpsContext()).toEqual({
      businessScopeId: undefined,
      clusterId: 2,
      namespace: '',
    });
  });

  it('gives URL query parameters priority over stored context', () => {
    setOpsContext({ businessScopeId: 1, clusterId: 10, namespace: 'staging' });
    const parsed = parseOpsContextFromQuery('?clusterId=99&namespace=canary');
    expect(parsed).toEqual({ clusterId: 99, namespace: 'canary' });
    expect(resolveOpsContext(getOpsContext(), '?clusterId=99')).toEqual({
      businessScopeId: 1,
      clusterId: 99,
      namespace: 'staging',
    });
  });

  it('updates React consumers via useOpsContext hook', () => {
    const { result } = renderHook(() => useOpsContext());
    expect(result.current.context).toEqual({
      businessScopeId: undefined,
      clusterId: undefined,
      namespace: '',
    });
    act(() => {
      result.current.setClusterId(7);
      result.current.setNamespace('orders');
    });
    expect(result.current.context).toEqual({
      businessScopeId: undefined,
      clusterId: 7,
      namespace: 'orders',
    });
    act(() => {
      result.current.clear();
    });
    expect(result.current.context).toEqual({
      businessScopeId: undefined,
      clusterId: undefined,
      namespace: '',
    });
  });
});
