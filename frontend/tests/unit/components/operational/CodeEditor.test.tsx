import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CodeEditor from '../../../../src/components/operational/CodeEditor';
import { validateCodeSyntax } from '../../../../src/components/operational/codeHelpers';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
});

describe('validateCodeSyntax', () => {
  it('validates JSON syntax accurately', () => {
    expect(validateCodeSyntax('{"ok": true}', 'json').valid).toBe(true);
    expect(validateCodeSyntax('{"ok": }', 'json').valid).toBe(false);
  });

  it('validates YAML indentation and quotes', () => {
    expect(validateCodeSyntax('name: app\nreplicas: 2', 'yaml').valid).toBe(true);
    expect(validateCodeSyntax('\tname: app', 'yaml').valid).toBe(false);
    expect(validateCodeSyntax('name: "unterminated', 'yaml').valid).toBe(false);
  });
});

describe('CodeEditor', () => {
  it('renders jsdom fallback textarea, validates JSON, and propagates edits', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <CodeEditor
        language="json"
        value='{"a": 1}'
        onChange={onChange}
        ariaLabel="Config JSON"
      />,
    );

    const textarea = screen.getByRole('textbox', { name: 'Config JSON' }) as HTMLTextAreaElement;
    expect(textarea.value).toBe('{"a": 1}');
    expect(screen.getByText('common.codeEditor.syntaxValid')).toBeTruthy();

    fireEvent.change(textarea, { target: { value: '{"a": ' } });
    expect(onChange).toHaveBeenCalledWith('{"a": ');

    rerender(
      <CodeEditor
        language="json"
        value='{"a": '
        onChange={onChange}
        ariaLabel="Config JSON"
      />,
    );
    expect(screen.getByText(/common\.codeEditor\.syntaxInvalid/)).toBeTruthy();
  });

  it('respects readOnly mode and supports copy button', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    render(<CodeEditor language="yaml" value="key: value" readOnly ariaLabel="YAML viewer" />);
    const textarea = screen.getByRole('textbox', { name: 'YAML viewer' }) as HTMLTextAreaElement;
    expect(textarea.readOnly).toBe(true);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'common.codeEditor.copy' }));
    });
    expect(writeText).toHaveBeenCalledWith('key: value');
  });
});
