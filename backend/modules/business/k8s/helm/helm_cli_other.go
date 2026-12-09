//go:build !windows

package helm

import "os/exec"

func configureHiddenCommand(_ *exec.Cmd) {
	// Intentionally no-op on non-Windows platforms where hidden console window attributes do not apply.
}
