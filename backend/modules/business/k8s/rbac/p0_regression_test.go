package rbac

import "testing"

func TestAllowedActionsContainExactRejectsSubstringBypass(t *testing.T) {
	if allowedActionsContainExact(`["myservice:view_only","service:view_extra"]`, "service:view") {
		t.Fatal("substring match bypassed exact action check")
	}
	if allowedActionsContainExact(`not-json`, "service:view") {
		t.Fatal("invalid JSON allowed action")
	}
	if !allowedActionsContainExact(`["configmap:create"," service:view "]`, "service:view") {
		t.Fatal("exact action entry was not matched")
	}
}
