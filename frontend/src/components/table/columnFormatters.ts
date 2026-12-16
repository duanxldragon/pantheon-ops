import { formatDateTime, isValidDateValue, type DateValue } from '../../core/format/dateTime';

export type TableColumnValueKind = 'text' | 'number' | 'datetime' | 'identifier';

export interface TableColumnFormatOptions {
  kind: TableColumnValueKind;
  /** Text shown for null/undefined/empty values (default '-'). */
  emptyText?: string;
}

export interface FormattedTableCell {
  text: string;
  className?: string;
  align?: 'right';
}

export interface TableFormatterBoundaryNote {
  /** Status values render through the Status component; actions through action cells. */
  status: 'use Status component (not a plain value formatter)';
  actions: 'use row action component (not a plain value formatter)';
}

export const TABLE_FORMATTER_BOUNDARIES: TableFormatterBoundaryNote = {
  status: 'use Status component (not a plain value formatter)',
  actions: 'use row action component (not a plain value formatter)',
};

function isEmptyValue(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/**
 * P4-03 / P4-08 unified table column formatter contract.
 * Shared by AppTable and any future DataGrid so value formatting (numbers,
 * dates, resource ids) and alignment stay consistent without per-page copies.
 */
export function formatTableCell(
  value: unknown,
  options: TableColumnFormatOptions,
): FormattedTableCell {
  const emptyText = options.emptyText ?? '-';
  if (isEmptyValue(value)) {
    if (options.kind === 'number') {
      return { text: emptyText, className: 'ds-tabular-nums', align: 'right' };
    }
    if (options.kind === 'datetime') {
      return { text: emptyText, className: 'ds-tabular-nums' };
    }
    return { text: emptyText };
  }

  switch (options.kind) {
    case 'number':
      if (typeof value === 'number' && !Number.isFinite(value)) {
        return { text: emptyText, className: 'ds-tabular-nums', align: 'right' };
      }
      return { text: String(value), className: 'ds-tabular-nums', align: 'right' };
    case 'datetime': {
      const dateValue = value as DateValue;
      if (!isValidDateValue(dateValue)) {
        return { text: String(value) };
      }
      return { text: formatDateTime(dateValue), className: 'ds-tabular-nums' };
    }
    case 'identifier':
      return { text: String(value), className: 'ds-mono ds-id' };
    case 'text':
    default:
      return { text: String(value) };
  }
}

/** Column-level props derived from a formatter contract (align / token class). */
export function getTableColumnFormatProps(options: TableColumnFormatOptions): {
  align?: 'right';
  className?: string;
} {
  switch (options.kind) {
    case 'number':
      return { align: 'right', className: 'ds-table-numeric' };
    case 'datetime':
      return { className: 'ds-tabular-nums' };
    case 'identifier':
      return { className: 'ds-mono ds-id' };
    default:
      return {};
  }
}
