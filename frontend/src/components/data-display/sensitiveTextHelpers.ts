export type SensitiveTextType = 'email' | 'phone' | 'generic';

function detectSensitiveType(value: string): SensitiveTextType {
  if (value.includes('@')) {
    return 'email';
  }
  const digitsOnly = value.replace(/[\s\-()+]/g, '');
  if (/^\d{7,}$/.test(digitsOnly)) {
    return 'phone';
  }
  return 'generic';
}

export function maskSensitiveValue(value: string, type?: SensitiveTextType): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  const resolvedType = type ?? detectSensitiveType(trimmed);

  if (resolvedType === 'email') {
    const atIndex = trimmed.indexOf('@');
    if (atIndex > 0) {
      const local = trimmed.slice(0, atIndex);
      const domain = trimmed.slice(atIndex);
      const visiblePrefix = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
      return `${visiblePrefix}***${domain}`;
    }
  }

  if (resolvedType === 'phone') {
    if (trimmed.length >= 7) {
      return `${trimmed.slice(0, 3)}****${trimmed.slice(-4)}`;
    }
    if (trimmed.length > 2) {
      return `${trimmed.slice(0, 1)}****${trimmed.slice(-1)}`;
    }
    return '****';
  }

  if (trimmed.length > 4) {
    return `${trimmed.slice(0, 2)}****${trimmed.slice(-2)}`;
  }
  return '****';
}
