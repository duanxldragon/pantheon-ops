import React from 'react';
import SubmitBar, { type SubmitBarProps } from './SubmitBar';

export interface FormModalFooterProps extends Omit<SubmitBarProps, 'submitText'> {
  submitText: React.ReactNode;
}

/**
 * Unified Modal/Drawer footer (P3-06): delegates to SubmitBar so cancel,
 * confirm, loading, disabled, status and error summary follow one contract.
 */
const FormModalFooter: React.FC<FormModalFooterProps> = ({ submitText, ...rest }) => (
  <SubmitBar {...rest} submitText={submitText} />
);

export default FormModalFooter;
