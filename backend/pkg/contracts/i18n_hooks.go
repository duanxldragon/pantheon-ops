package contracts

import (
	"errors"
	"strings"
	"sync"
)

// I18nHooks is the cross-layer seam that lets the system/i18n module expose
// cache refresh and built-in lookup to business overlays without business code
// importing system module internals. The composition root wires it once when
// system/i18n initializes.
type I18nHooks struct {
	ReloadDefaultCache func() error
	BuiltinLocaleValue func(locale, key string) (string, bool)
}

var (
	i18nHooksMu sync.RWMutex
	i18nHooks   *I18nHooks
)

// RegisterI18nHooks installs the single system/i18n implementation. It rejects
// nil reload handlers and duplicate registration after startup wiring.
func RegisterI18nHooks(hooks I18nHooks) error {
	if hooks.ReloadDefaultCache == nil || hooks.BuiltinLocaleValue == nil {
		return errors.New("contracts: i18n hooks require reload and builtin lookup")
	}
	i18nHooksMu.Lock()
	defer i18nHooksMu.Unlock()
	if i18nHooks != nil {
		return errors.New("contracts: i18n hooks already registered")
	}
	copied := hooks
	i18nHooks = &copied
	return nil
}

// ReloadI18nDefaultCache refreshes the process-wide i18n cache. It is a no-op
// when no i18n service has been created yet.
func ReloadI18nDefaultCache() error {
	i18nHooksMu.RLock()
	hooks := i18nHooks
	i18nHooksMu.RUnlock()
	if hooks == nil {
		return nil
	}
	return hooks.ReloadDefaultCache()
}

// BuiltinI18nLocaleValue returns the Base built-in translation for a locale and
// key, allowing business overlays to detect untouched default rows before
// replacing brand copy while preserving operator customizations.
func BuiltinI18nLocaleValue(locale, key string) (string, bool) {
	i18nHooksMu.RLock()
	hooks := i18nHooks
	i18nHooksMu.RUnlock()
	if hooks == nil {
		return "", false
	}
	return hooks.BuiltinLocaleValue(strings.TrimSpace(locale), key)
}
