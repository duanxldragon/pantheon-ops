import React from 'react';
import './layout.css';

export type PageContainerWidth = 'narrow' | 'standard' | 'wide' | 'fluid' | 'workbench';

interface PageContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  /** Content width pattern (P2-02). Defaults to fluid to preserve legacy pages. */
  width?: PageContainerWidth;
}

const PageContainer: React.FC<PageContainerProps> = ({
  children,
  className,
  width = 'fluid',
  ...rest
}) => (
  <div
    className={['page-container', `page-container--width-${width}`, className]
      .filter(Boolean)
      .join(' ')}
    data-page-width={width}
    {...rest}
  >
    {children}
  </div>
);

export default PageContainer;
