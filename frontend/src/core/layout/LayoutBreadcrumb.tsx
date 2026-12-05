import React from 'react';
import { Breadcrumb } from '@arco-design/web-react';
import { getShellHomePath } from '../router/defaultPath';
import { findRouteByPath } from '../router/modules';
import type { LayoutBreadcrumbItem } from './useLayoutMenu';

interface LayoutBreadcrumbProps {
  items: LayoutBreadcrumbItem[];
  onNavigate?: (path: string) => void;
  homePath?: string;
}

function resolveNavigableBreadcrumbPath(path: string, homePath: string): string | null {
  const trimmed = path?.trim();
  if (!trimmed?.startsWith('/')) {
    return null;
  }
  if (trimmed === '/') {
    return homePath;
  }
  return findRouteByPath(trimmed) ? trimmed : null;
}

const LayoutBreadcrumb: React.FC<LayoutBreadcrumbProps> = ({
  items,
  onNavigate,
  homePath = getShellHomePath(),
}) => {
  return (
    <Breadcrumb className="app-shell__header-breadcrumb">
      {items.map((item, index) => {
        const isLast = index === items.length - 1;
        const targetPath =
          !isLast && onNavigate ? resolveNavigableBreadcrumbPath(item.path, homePath) : null;
        return (
          <Breadcrumb.Item key={`${item.path}-${item.label}`}>
            {targetPath ? (
              <button
                type="button"
                className="app-shell__breadcrumb-link"
                onClick={() => onNavigate?.(targetPath)}
              >
                {item.label}
              </button>
            ) : (
              item.label
            )}
          </Breadcrumb.Item>
        );
      })}
    </Breadcrumb>
  );
};

export default LayoutBreadcrumb;
