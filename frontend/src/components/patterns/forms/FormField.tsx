import React, { useId, type ReactNode } from 'react';
import './form-field.css';

export interface FormFieldProps {
  label: ReactNode;
  /** Optional explicit control id; otherwise FormField generates one and clones the child. */
  id?: string;
  required?: boolean;
  description?: ReactNode;
  helpText?: ReactNode;
  error?: ReactNode;
  disabled?: boolean;
  readOnly?: boolean;
  loading?: boolean;
  /** Dependency hint (e.g. "Enabled when ...") shown under the control. */
  dependency?: ReactNode;
  /** Shown when disabled so users understand why (P3-02). */
  disabledReason?: ReactNode;
  /** Forwarded to the child control when the control has no placeholder. */
  placeholder?: string;
  className?: string;
  children: ReactNode;
}

type ControlProps = Record<string, unknown>;

interface FieldIds {
  descriptionId: string;
  helpId: string;
  dependencyId: string;
  errorId: string;
  reasonId: string;
}

interface ControlMergeOptions {
  controlId: string;
  required: boolean;
  error: ReactNode;
  disabled: boolean;
  readOnly: boolean;
  loading: boolean;
  placeholder?: string;
  describedBy: string;
}

function resolveFieldState(
  error: ReactNode,
  disabled: boolean,
  loading: boolean,
): 'error' | 'disabled' | 'loading' | 'default' {
  if (error) return 'error';
  if (disabled) return 'disabled';
  if (loading) return 'loading';
  return 'default';
}

function buildFormFieldClassName(
  error: ReactNode,
  disabled: boolean,
  loading: boolean,
  className?: string,
): string {
  const classes = ['ds-form-field'];
  if (error) classes.push('ds-form-field--error');
  if (disabled) classes.push('ds-form-field--disabled');
  if (loading) classes.push('ds-form-field--loading');
  if (className) classes.push(className);
  return classes.join(' ');
}

function resolveControlId(
  id: string | undefined,
  childProps: ControlProps | null,
  generatedId: string,
): string {
  if (id) return id;
  if (typeof childProps?.id === 'string') return childProps.id;
  return generatedId;
}

function buildFieldDescribedBy(
  ids: FieldIds,
  description: ReactNode,
  helpVisible: boolean,
  dependency: ReactNode,
  error: ReactNode,
  showDisabledReason: boolean,
): string {
  const describedByIds: string[] = [];
  if (description) describedByIds.push(ids.descriptionId);
  if (helpVisible) describedByIds.push(ids.helpId);
  if (dependency) describedByIds.push(ids.dependencyId);
  if (error) describedByIds.push(ids.errorId);
  if (showDisabledReason) describedByIds.push(ids.reasonId);
  return describedByIds.join(' ');
}

function withFieldControlProps(
  children: ReactNode,
  childProps: ControlProps | null,
  options: ControlMergeOptions,
): ReactNode {
  if (!React.isValidElement(children) || !childProps) return children;
  const nextProps: ControlProps = {
    // Explicit FormField id wins over a child-owned id so label htmlFor and
    // the control id always stay in sync.
    id: options.controlId,
  };
  if (options.required) nextProps['aria-required'] = true;
  if (options.error) nextProps['aria-invalid'] = true;
  const mergedDescribedBy = [childProps['aria-describedby'], options.describedBy]
    .filter(Boolean)
    .join(' ');
  if (mergedDescribedBy) nextProps['aria-describedby'] = mergedDescribedBy;
  if (options.disabled) nextProps.disabled = true;
  if (options.readOnly) nextProps.readOnly = true;
  if (options.loading) nextProps['aria-busy'] = true;
  if (options.placeholder !== undefined && childProps.placeholder === undefined) {
    nextProps.placeholder = options.placeholder;
  }
  return React.cloneElement(children as React.ReactElement<ControlProps>, nextProps);
}

/**
 * P3-04 unified form field contract: label, required, description, help,
 * validation error, disabled/readonly, loading, dependency and accessible
 * aria wiring. Works with Arco controls or native inputs.
 */
const FormField: React.FC<FormFieldProps> = ({
  label,
  id,
  required = false,
  description,
  helpText,
  error,
  disabled = false,
  readOnly = false,
  loading = false,
  dependency,
  disabledReason,
  placeholder,
  className,
  children,
}) => {
  const generatedId = useId();
  const childProps = React.isValidElement(children) ? (children.props as ControlProps) : null;
  const controlId = resolveControlId(id, childProps, generatedId);
  const ids: FieldIds = {
    descriptionId: `${controlId}-description`,
    helpId: `${controlId}-help`,
    dependencyId: `${controlId}-dependency`,
    errorId: `${controlId}-error`,
    reasonId: `${controlId}-disabled-reason`,
  };
  const helpVisible = Boolean(helpText) && !error;
  const describedBy = buildFieldDescribedBy(
    ids,
    description,
    helpVisible,
    dependency,
    error,
    disabled && Boolean(disabledReason),
  );
  const control = withFieldControlProps(children, childProps, {
    controlId,
    required,
    error,
    disabled,
    readOnly,
    loading,
    placeholder,
    describedBy,
  });

  return (
    <div
      className={buildFormFieldClassName(error, disabled, loading, className)}
      data-field-state={resolveFieldState(error, disabled, loading)}
    >
      <label className="ds-form-field__label" htmlFor={controlId}>
        <span className="ds-form-field__label-text">{label}</span>
        {required ? (
          <span className="ds-form-field__required" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {description ? (
        <div id={ids.descriptionId} className="ds-form-field__description">
          {description}
        </div>
      ) : null}
      <div className="ds-form-field__control">
        {control}
        {loading ? <span className="ds-form-field__spinner" aria-hidden="true" /> : null}
      </div>
      {helpVisible ? (
        <div id={ids.helpId} className="ds-form-field__help">
          {helpText}
        </div>
      ) : null}
      {dependency ? (
        <div id={ids.dependencyId} className="ds-form-field__dependency">
          {dependency}
        </div>
      ) : null}
      {disabled && disabledReason ? (
        <div id={ids.reasonId} className="ds-form-field__reason">
          {disabledReason}
        </div>
      ) : null}
      {error ? (
        <div id={ids.errorId} className="ds-form-field__error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
};

export default FormField;
