// Package filemanager implements the CMDB host file manager business API over
// the shared remote-access SFTP provider. Authorization (tenant, DataScope,
// host resource and RBAC permission) is enforced before provider calls; path
// safety, symlink containment, streaming and atomic upload commit live in the
// shared provider.
package filemanager

// MkdirRequest creates one directory at an absolute virtual path.
type MkdirRequest struct {
	Path string `json:"path"`
}

// RenameRequest renames a file or directory without overwriting an existing
// destination.
type RenameRequest struct {
	From string `json:"from"`
	To   string `json:"to"`
}
