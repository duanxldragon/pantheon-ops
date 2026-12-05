//go:build !windows

package helm

import "os/exec"

func configureHiddenCommand(_ *exec.Cmd) {}
