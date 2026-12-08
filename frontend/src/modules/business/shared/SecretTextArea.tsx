import { useState } from 'react';
import { Input } from '@arco-design/web-react';
import { IconEye, IconEyeInvisible } from '@arco-design/web-react/icon';
import { useTranslation } from 'react-i18next';
import './secret-text-area.css';

// Multi-line counterpart of PasswordInput: kubeconfigs and PEM keys need
// newlines. Chromium uses `-webkit-text-security: disc`, while non-Chromium
// engines (Firefox) fall back to CSS visual redaction + clipboard copy guard
// when hidden so multi-line secrets never render in plain text on screen.
type SecretTextAreaProps = React.ComponentProps<typeof Input.TextArea>;

function supportsNativeTextSecurity(): boolean {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') {
    return true;
  }
  return CSS.supports('-webkit-text-security', 'disc');
}

export default function SecretTextArea({
  className,
  disabled,
  onCopy,
  onCut,
  ...props
}: Readonly<SecretTextAreaProps>) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const useFallbackMask = !visible && !supportsNativeTextSecurity();

  return (
    <div className="secret-text-area" data-masked={visible ? 'false' : 'true'}>
      <Input.TextArea
        {...props}
        disabled={disabled}
        onCopy={(event) => {
          if (!visible) {
            event.preventDefault();
            return;
          }
          onCopy?.(event);
        }}
        onCut={(event) => {
          if (!visible) {
            event.preventDefault();
            return;
          }
          onCut?.(event);
        }}
        className={[
          visible ? '' : 'secret-text-area__masked',
          useFallbackMask ? 'secret-text-area__masked--fallback' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      />
      <button
        type="button"
        className="password-input__toggle secret-text-area__toggle"
        disabled={disabled}
        aria-pressed={visible}
        aria-label={t(visible ? 'auth.password.hide' : 'auth.password.show')}
        onClick={() => setVisible((next) => !next)}
      >
        {visible ? <IconEye /> : <IconEyeInvisible />}
      </button>
    </div>
  );
}
