import React from 'react';
import { PageHeader as BasePageHeader } from '../../../components';

interface BusinessPageHeaderProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  extra?: React.ReactNode;
  status?: React.ReactNode;
  className?: string;
}

const BusinessPageHeader: React.FC<BusinessPageHeaderProps> = ({
  title,
  subtitle,
  extra,
  status,
  className,
}) => (
  <BasePageHeader
    title={title ?? ''}
    description={subtitle}
    status={status}
    actions={extra}
    className={className}
  />
);

export default BusinessPageHeader;
