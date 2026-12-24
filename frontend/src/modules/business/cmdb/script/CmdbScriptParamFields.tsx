import { Input, InputNumber, Select, Switch, Typography } from '@arco-design/web-react';
import type {
  ScriptParamValue,
  ScriptParamValues,
  ScriptParameterDef,
} from './scriptDsl';

interface CmdbScriptParamFieldsProps {
  readonly parameters: ScriptParameterDef[];
  readonly values: ScriptParamValues;
  readonly fieldErrors: Record<string, string>;
  readonly disabled?: boolean;
  readonly onChange: (key: string, value: ScriptParamValue) => void;
  readonly translateKey: (key: string) => string;
}

export default function CmdbScriptParamFields({
  parameters,
  values,
  fieldErrors,
  disabled = false,
  onChange,
  translateKey,
}: Readonly<CmdbScriptParamFieldsProps>) {
  return (
    <div className="cmdb-script-run-grid">
      {parameters.map((def) => {
        const label = def.label || def.key;
        const value = values[def.key];
        const fieldError = fieldErrors[def.key];
        let control;
        if (def.type === 'enum') {
          control = (
            <Select
              value={typeof value === 'string' && value !== '' ? value : undefined}
              onChange={(next) => onChange(def.key, String(next || ''))}
              aria-label={label}
              disabled={disabled}
            >
              {(def.options || []).map((option) => (
                <Select.Option key={option} value={option}>
                  {option}
                </Select.Option>
              ))}
            </Select>
          );
        } else if (def.type === 'number') {
          control = (
            <InputNumber
              value={typeof value === 'number' ? value : undefined}
              min={def.min}
              max={def.max}
              onChange={(next) => onChange(def.key, typeof next === 'number' ? next : undefined)}
              aria-label={label}
              className="ops-full-width"
              disabled={disabled}
            />
          );
        } else if (def.type === 'boolean') {
          control = (
            <Switch
              checked={Boolean(value)}
              onChange={(checked) => onChange(def.key, checked)}
              disabled={disabled}
            />
          );
        } else {
          control = (
            <Input
              value={typeof value === 'string' ? value : ''}
              maxLength={def.maxLength && def.maxLength > 0 ? def.maxLength : undefined}
              onChange={(next) => onChange(def.key, next)}
              aria-label={label}
              disabled={disabled}
            />
          );
        }
        return (
          <div key={def.key} className="cmdb-script-run-field">
            <Typography.Text>
              {label}
              {def.required ? <span className="cmdb-script-required"> *</span> : null}
            </Typography.Text>
            {control}
            {def.description ? (
              <Typography.Text type="secondary" className="cmdb-script-run-hint">
                {def.description}
              </Typography.Text>
            ) : null}
            {fieldError ? (
              <Typography.Text type="error" className="cmdb-script-run-hint">
                {translateKey(fieldError)}
              </Typography.Text>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
