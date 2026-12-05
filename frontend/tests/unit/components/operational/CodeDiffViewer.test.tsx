import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CodeDiffViewer from '../../../../src/components/operational/CodeDiffViewer';
import {
  computeLineDiff,
  maskSensitiveText,
} from '../../../../src/components/operational/codeHelpers';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

afterEach(() => {
  cleanup();
});

describe('CodeDiffViewer helpers', () => {
  it('masks sensitive keys in JSON and YAML snippets', () => {
    const jsonMasked = maskSensitiveText('{\n  "apiToken": "live-123",\n  "host": "db-1"\n}');
    expect(jsonMasked).toContain('"apiToken": "***"');
    expect(jsonMasked).toContain('"host": "db-1"');

    const yamlMasked = maskSensitiveText('db_password: s3cr3t\nport: 3306');
    expect(yamlMasked).toContain('db_password: ***');
    expect(yamlMasked).toContain('port: 3306');
  });

  it('computes line-level diff rows accurately', () => {
    const rows = computeLineDiff('a\nb\nc', 'a\nb2\nc\nd');
    expect(rows.some((r) => r.kind === 'removed' && r.text === 'b')).toBe(true);
    expect(rows.some((r) => r.kind === 'added' && r.text === 'b2')).toBe(true);
    expect(rows.some((r) => r.kind === 'added' && r.text === 'd')).toBe(true);
  });
});

describe('CodeDiffViewer', () => {
  it('masks sensitive lines, switches unified/split mode, and filters unchanged lines', () => {
    const original = 'host: app-1\nsecretKey: old-secret\nreplicas: 2';
    const modified = 'host: app-1\nsecretKey: new-secret\nreplicas: 4';

    const { container } = render(
      <CodeDiffViewer original={original} modified={modified} language="yaml" />,
    );

    expect(container.textContent).not.toContain('old-secret');
    expect(container.textContent).not.toContain('new-secret');
    expect(container.textContent).toContain('secretKey: ***');
    expect(container.textContent).toContain('host: app-1');

    // Toggle only-changes: unchanged host line should disappear
    const toggle = screen.getByRole('switch', { name: 'common.codeDiff.onlyChanges' });
    fireEvent.click(toggle);
    expect(container.textContent).not.toContain('host: app-1');
    expect(container.textContent).toContain('replicas: 4');

    // Switch to split view
    fireEvent.click(screen.getByRole('button', { name: 'common.codeDiff.split' }));
    expect(container.querySelector('.code-diff-viewer__split')).not.toBeNull();
  });
});
