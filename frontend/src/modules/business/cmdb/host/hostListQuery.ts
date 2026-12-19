import type { HostListQuery, HostSortOrder } from './api';
import type { GroupRow } from '../group/api';

export const HOST_SORTABLE_FIELDS = [
  'hostname',
  'ip',
  'os',
  'status',
  'connectivityState',
  'businessScopeName',
] as const;

export type HostSortableField = (typeof HOST_SORTABLE_FIELDS)[number];

export interface HostSortValue {
  sortBy?: HostSortableField;
  sortOrder?: HostSortOrder;
}

/**
 * Convert an Arco table sorter payload into the backend whitelist query fields.
 * Unknown fields or a cleared sorter fall back to the default ordering.
 */
export function resolveHostSort(
  field: string | null | undefined,
  direction: string | null | undefined,
): HostSortValue {
  if (!field || !HOST_SORTABLE_FIELDS.includes(field as HostSortableField)) {
    return {};
  }
  if (direction !== 'ascend' && direction !== 'descend') {
    return {};
  }
  return {
    sortBy: field as HostSortableField,
    sortOrder: direction === 'ascend' ? 'asc' : 'desc',
  };
}

export interface GroupFilterOption {
  id: number;
  name: string;
  fullPath: string;
}

export function flattenGroupOptions(groups: GroupRow[], parentPath = ''): GroupFilterOption[] {
  const options: GroupFilterOption[] = [];
  for (const group of groups) {
    const fullPath = parentPath ? `${parentPath} / ${group.name}` : group.name;
    options.push({ id: group.id, name: group.name, fullPath });
    if (group.children?.length) {
      options.push(...flattenGroupOptions(group.children, fullPath));
    }
  }
  return options;
}

export function countActiveHostFilters(query: HostListQuery): number {
  const candidates = [
    query.keyword,
    query.status,
    query.lifecycleState,
    query.connectivityState,
    query.sourceType,
    query.os,
    query.businessScopeId,
    query.groupId,
    query.labelKey,
    query.labelValue,
  ];
  return candidates.filter((value) => value !== undefined && value !== null && value !== '').length;
}
