import { describe, expect, it } from 'vitest';
import {
  countActiveHostFilters,
  flattenGroupOptions,
  resolveHostSort,
} from '../../../../src/modules/business/cmdb/host/hostListQuery';
import type { GroupRow } from '../../../../src/modules/business/cmdb/group/api';

function group(partial: Partial<GroupRow> & Pick<GroupRow, 'id' | 'name'>): GroupRow {
  return {
    parentId: 0,
    description: '',
    conditions: { operator: 'AND', rules: [] },
    memberCount: 0,
    aggregateMemberCount: 0,
    childCount: 0,
    descendantGroupCount: 0,
    createdAt: '',
    updatedAt: '',
    ...partial,
  };
}

describe('CMDB host list query helpers', () => {
  it('maps only whitelisted Arco sorter fields to backend sort query fields', () => {
    expect(resolveHostSort('hostname', 'ascend')).toEqual({ sortBy: 'hostname', sortOrder: 'asc' });
    expect(resolveHostSort('connectivityState', 'descend')).toEqual({
      sortBy: 'connectivityState',
      sortOrder: 'desc',
    });
    expect(resolveHostSort('id; DROP TABLE biz_cmdb_host', 'ascend')).toEqual({});
    expect(resolveHostSort('hostname', 'cancel')).toEqual({});
  });

  it('flattens nested group trees for the group filter', () => {
    const tree = [
      group({
        id: 1,
        name: 'Prod',
        children: [group({ id: 2, parentId: 1, name: 'Web' })],
      }),
    ];
    expect(flattenGroupOptions(tree)).toEqual([
      { id: 1, name: 'Prod', fullPath: 'Prod' },
      { id: 2, name: 'Web', fullPath: 'Prod / Web' },
    ]);
  });

  it('counts active host filters including zero-safe values', () => {
    expect(countActiveHostFilters({ page: 1, pageSize: 10 })).toBe(0);
    expect(
      countActiveHostFilters({
        keyword: 'web',
        status: 'online',
        connectivityState: 'reachable',
        groupId: 2,
        labelKey: 'env',
      }),
    ).toBe(5);
  });
});
