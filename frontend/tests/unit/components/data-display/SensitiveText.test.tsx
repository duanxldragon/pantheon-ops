import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import SensitiveText from '../../../../src/components/data-display/SensitiveText';
import { maskSensitiveValue } from '../../../../src/components/data-display/sensitiveTextHelpers';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
});

describe('maskSensitiveValue', () => {
  it('masks email addresses while preserving prefix and domain', () => {
    expect(maskSensitiveValue('alice@example.com', 'email')).toBe('al***@example.com');
    expect(maskSensitiveValue('a@example.com', 'email')).toBe('a***@example.com');
  });

  it('masks phone numbers while keeping prefix and last four digits', () => {
    expect(maskSensitiveValue('13812345678', 'phone')).toBe('138****5678');
    expect(maskSensitiveValue('1234', 'phone')).toBe('1****4');
  });

  it('auto-detects email, phone, and generic strings', () => {
    expect(maskSensitiveValue('ops@corp.io')).toBe('op***@corp.io');
    expect(maskSensitiveValue('13900001234')).toBe('139****1234');
    expect(maskSensitiveValue('secret-key-99')).toBe('se****99');
  });
});

describe('SensitiveText', () => {
  it('renders fallback for empty values', () => {
    const { container } = render(<SensitiveText value="" fallback="N/A" />);
    expect(container.textContent).toBe('N/A');
  });

  it('masks by default and toggles plain text on click', () => {
    render(<SensitiveText value="alice@example.com" type="email" />);

    expect(screen.getByText('al***@example.com')).toBeTruthy();
    expect(screen.queryByText('alice@example.com')).toBeNull();

    const toggle = screen.getByRole('button', { name: 'common.sensitive.show' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(toggle);
    expect(screen.getByText('alice@example.com')).toBeTruthy();
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(toggle);
    expect(screen.getByText('al***@example.com')).toBeTruthy();
  });

  it('never reveals when allowReveal is false', () => {
    render(<SensitiveText value="13812345678" type="phone" allowReveal={false} />);
    expect(screen.getByText('138****5678')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
