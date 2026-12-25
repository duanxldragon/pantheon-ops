package contracts

import "testing"

func TestRegisterI18nHooksRejectsNilAndDuplicate(t *testing.T) {
	i18nHooksMu.Lock()
	previous := i18nHooks
	i18nHooks = nil
	i18nHooksMu.Unlock()
	t.Cleanup(func() {
		i18nHooksMu.Lock()
		i18nHooks = previous
		i18nHooksMu.Unlock()
	})

	if err := RegisterI18nHooks(I18nHooks{}); err == nil {
		t.Fatal("expected nil hooks to be rejected")
	}
	first := I18nHooks{
		ReloadDefaultCache: func() error { return nil },
		BuiltinLocaleValue: func(string, string) (string, bool) { return "", false },
	}
	if err := RegisterI18nHooks(first); err != nil {
		t.Fatalf("first registration: %v", err)
	}
	if err := RegisterI18nHooks(first); err == nil {
		t.Fatal("expected duplicate registration to be rejected")
	}
}

func TestI18nHookAccessorsDelegate(t *testing.T) {
	i18nHooksMu.Lock()
	previous := i18nHooks
	i18nHooks = nil
	i18nHooksMu.Unlock()
	t.Cleanup(func() {
		i18nHooksMu.Lock()
		i18nHooks = previous
		i18nHooksMu.Unlock()
	})

	if err := ReloadI18nDefaultCache(); err != nil {
		t.Fatalf("unregistered reload should be a no-op: %v", err)
	}
	if _, ok := BuiltinI18nLocaleValue("en-US", "common.empty"); ok {
		t.Fatal("unregistered lookup should return false")
	}

	reloaded := false
	if err := RegisterI18nHooks(I18nHooks{
		ReloadDefaultCache: func() error {
			reloaded = true
			return nil
		},
		BuiltinLocaleValue: func(locale, key string) (string, bool) {
			return locale + ":" + key, true
		},
	}); err != nil {
		t.Fatalf("register hooks: %v", err)
	}
	if err := ReloadI18nDefaultCache(); err != nil || !reloaded {
		t.Fatalf("reload delegate: reloaded=%v err=%v", reloaded, err)
	}
	value, ok := BuiltinI18nLocaleValue("en-US", "common.empty")
	if !ok || value != "en-US:common.empty" {
		t.Fatalf("builtin delegate = %q, %v", value, ok)
	}
}
