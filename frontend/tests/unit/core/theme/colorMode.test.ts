import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import {
  normalizeColorMode,
  getStoredColorMode,
  applyColorMode,
  initializePantheonColorMode,
  usePantheonColorMode,
} from '../../../../src/core/theme/colorMode'

describe('normalizeColorMode', () => {
  it('returns light for undefined', () => expect(normalizeColorMode(undefined)).toBe('light'))
  it('returns light for null', () => expect(normalizeColorMode(null)).toBe('light'))
  it('returns light for unknown value', () => expect(normalizeColorMode('blue')).toBe('light'))
  it('returns dark for dark', () => expect(normalizeColorMode('dark')).toBe('dark'))
  it('returns light for light', () => expect(normalizeColorMode('light')).toBe('light'))
  it('returns system for system', () => expect(normalizeColorMode('system')).toBe('system'))
})

describe('getStoredColorMode', () => {
  beforeEach(() => localStorage.clear())

  it('returns a valid mode when nothing stored', () => {
    expect(['light', 'dark']).toContain(getStoredColorMode())
  })

  it('returns stored dark value', () => {
    localStorage.setItem('pantheon_color_mode', 'dark')
    expect(getStoredColorMode()).toBe('dark')
  })

  it('ignores invalid stored value', () => {
    localStorage.setItem('pantheon_color_mode', 'invalid')
    expect(['light', 'dark']).toContain(getStoredColorMode())
  })
})

describe('applyColorMode', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-color-mode')
    document.body.removeAttribute('arco-theme')
  })

  it('sets data-color-mode on documentElement', () => {
    applyColorMode('dark')
    expect(document.documentElement.dataset.colorMode).toBe('dark')
  })

  it('sets arco-theme on body', () => {
    applyColorMode('light')
    expect(document.body.getAttribute('arco-theme')).toBe('light')
  })

  it('persists to localStorage when persist=true', () => {
    applyColorMode('dark', true)
    expect(localStorage.getItem('pantheon_color_mode')).toBe('dark')
  })

  it('does not persist when persist=false', () => {
    applyColorMode('dark', false)
    expect(localStorage.getItem('pantheon_color_mode')).toBeNull()
  })
})

describe('initializePantheonColorMode', () => {
  beforeEach(() => localStorage.clear())

  it('returns a valid color mode', () => {
    const result = initializePantheonColorMode()
    expect(['light', 'dark']).toContain(result)
  })
})

describe('colorMode environment boundaries', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('returns light and skips DOM writes when document is unavailable', () => {
    vi.stubGlobal('document', undefined)
    expect(getStoredColorMode()).toBe('light')
    expect(() => applyColorMode('dark')).not.toThrow()
    expect(initializePantheonColorMode()).toBe('light')
  })

  it('ignores system listener attachment when matchMedia has no addEventListener', () => {
    const originalMatchMedia = globalThis.matchMedia
    Object.defineProperty(globalThis, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: false, media: '(prefers-color-scheme: dark)' }),
    })
    try {
      expect(initializePantheonColorMode()).toBe('light')
    } finally {
      Object.defineProperty(globalThis, 'matchMedia', {
        configurable: true,
        value: originalMatchMedia,
      })
    }
  })

  it('handles system media changes for stored, system and unstored preferences', async () => {
    vi.resetModules()
    const { initializePantheonColorMode: initializeFresh } = await import(
      '../../../../src/core/theme/colorMode'
    )
    const listeners: Array<() => void> = []
    let matchesDark = false
    const originalMatchMedia = globalThis.matchMedia
    Object.defineProperty(globalThis, 'matchMedia', {
      configurable: true,
      value: () => ({
        get matches() {
          return matchesDark
        },
        media: '(prefers-color-scheme: dark)',
        addEventListener: (_event: string, listener: () => void) => {
          listeners.push(listener)
        },
        removeEventListener: () => undefined,
      }),
    })
    const events: string[] = []
    const handleEvent = (event: Event) => {
      events.push((event as CustomEvent<string>).detail)
    }
    globalThis.addEventListener('pantheon-color-mode-change', handleEvent)
    try {
      localStorage.setItem('pantheon_color_mode', 'dark')
      initializeFresh()
      expect(listeners).toHaveLength(1)
      matchesDark = true
      const eventsBeforeMediaChange = events.length
      listeners.forEach((listener) => listener())
      expect(events).toHaveLength(eventsBeforeMediaChange)
      expect(document.documentElement.dataset.colorMode).toBe('dark')
      expect(events.at(-1)).toBe('dark')

      localStorage.setItem('pantheon_color_mode', 'system')
      matchesDark = false
      listeners.forEach((listener) => listener())
      expect(document.documentElement.dataset.colorMode).toBe('light')
      expect(events.at(-1)).toBe('system')

      localStorage.removeItem('pantheon_color_mode')
      matchesDark = true
      listeners.forEach((listener) => listener())
      expect(document.documentElement.dataset.colorMode).toBe('dark')
      expect(events.at(-1)).toBe('dark')
    } finally {
      globalThis.removeEventListener('pantheon-color-mode-change', handleEvent)
      Object.defineProperty(globalThis, 'matchMedia', {
        configurable: true,
        value: originalMatchMedia,
      })
    }
  })
})

describe('usePantheonColorMode', () => {
  beforeEach(() => localStorage.clear())

  it('returns current color mode', () => {
    const { result } = renderHook(() => usePantheonColorMode())
    expect(['light', 'dark']).toContain(result.current.colorMode)
  })

  it('setColorMode updates the mode', () => {
    const { result } = renderHook(() => usePantheonColorMode())
    act(() => result.current.setColorMode('dark'))
    expect(result.current.colorMode).toBe('dark')
  })

  it('toggleColorMode flips the mode', () => {
    const { result } = renderHook(() => usePantheonColorMode())
    const initial = result.current.colorMode
    act(() => result.current.toggleColorMode())
    expect(result.current.colorMode).toBe(initial === 'dark' ? 'light' : 'dark')
  })

  it('supports system mode and resolves DOM attributes from prefers-color-scheme', () => {
    const listeners: Array<(event: MediaQueryListEvent) => void> = []
    let matchesDark = true
    const originalMatchMedia = globalThis.matchMedia
    Object.defineProperty(globalThis, 'matchMedia', {
      configurable: true,
      value: () => ({
        get matches() {
          return matchesDark
        },
        media: '(prefers-color-scheme: dark)',
        addEventListener: (_event: string, listener: (e: MediaQueryListEvent) => void) => {
          listeners.push(listener)
        },
        removeEventListener: (_event: string, listener: (e: MediaQueryListEvent) => void) => {
          const idx = listeners.indexOf(listener)
          if (idx >= 0) listeners.splice(idx, 1)
        },
      }),
    })

    try {
      const { result } = renderHook(() => usePantheonColorMode())
      act(() => result.current.setColorMode('system'))
      expect(result.current.colorMode).toBe('system')
      expect(result.current.resolvedColorMode).toBe('dark')
      expect(document.documentElement.dataset.colorMode).toBe('dark')
      expect(localStorage.getItem('pantheon_color_mode')).toBe('system')

      matchesDark = false
      act(() => {
        listeners.forEach((fn) => fn({ matches: false } as MediaQueryListEvent))
      })
      expect(result.current.resolvedColorMode).toBe('light')
      expect(document.documentElement.dataset.colorMode).toBe('light')
    } finally {
      Object.defineProperty(globalThis, 'matchMedia', {
        configurable: true,
        value: originalMatchMedia,
      })
    }
  })
})
