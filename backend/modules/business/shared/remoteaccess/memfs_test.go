package remoteaccess

import (
	"bytes"
	"errors"
	"io"
	"os"
	"path"
	"sort"
	"strings"
	"sync"
	"time"
)

type memNode struct {
	kind    byte // 'd' directory, 'f' file, 'l' symlink
	data    []byte
	target  string
	mode    os.FileMode
	modTime time.Time
}

type memInfo struct {
	name    string
	size    int64
	mode    os.FileMode
	modTime time.Time
}

func (m memInfo) Name() string       { return m.name }
func (m memInfo) Size() int64        { return m.size }
func (m memInfo) Mode() os.FileMode  { return m.mode }
func (m memInfo) ModTime() time.Time { return m.modTime }
func (m memInfo) IsDir() bool        { return m.mode.IsDir() }
func (m memInfo) Sys() any           { return nil }

type memFS struct {
	mu    sync.Mutex
	nodes map[string]*memNode
}

func newMemFS() *memFS {
	now := time.Unix(1700000000, 0)
	f := &memFS{nodes: map[string]*memNode{}}
	f.nodes["/"] = &memNode{kind: 'd', mode: 0o755, modTime: now}
	for _, dir := range []string{"/home", "/home/tester", "/etc"} {
		f.nodes[dir] = &memNode{kind: 'd', mode: 0o755, modTime: now}
	}
	f.nodes["/etc/passwd"] = &memNode{kind: 'f', data: []byte("root:x:0:0"), mode: 0o644, modTime: now}
	f.nodes["/home/tester/readme.txt"] = &memNode{kind: 'f', data: []byte("hello"), mode: 0o644, modTime: now}
	f.nodes["/home/tester/sub"] = &memNode{kind: 'd', mode: 0o755, modTime: now}
	f.nodes["/home/tester/sub/a.txt"] = &memNode{kind: 'f', data: []byte("a"), mode: 0o644, modTime: now}
	f.nodes["/home/tester/escape"] = &memNode{kind: 'l', target: "/etc", mode: 0o777, modTime: now}
	f.nodes["/home/tester/link-inside"] = &memNode{kind: 'l', target: "readme.txt", mode: 0o777, modTime: now}
	return f
}

func cleanMemPath(p string) string {
	if p == "" {
		return "/"
	}
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	cleaned := path.Clean(p)
	if cleaned == "." {
		return "/"
	}
	return cleaned
}

func memParent(p string) string {
	parent := path.Dir(p)
	if parent == "." {
		return "/"
	}
	return parent
}

func memJoin(dir, name string) string {
	if dir == "/" {
		return "/" + name
	}
	return dir + "/" + name
}

func (f *memFS) lstatLocked(p string) (os.FileInfo, error) {
	p = cleanMemPath(p)
	node, ok := f.nodes[p]
	if !ok {
		return nil, os.ErrNotExist
	}
	return memInfoFor(path.Base(p), node), nil
}

func memInfoFor(name string, node *memNode) memInfo {
	now := node.modTime
	if now.IsZero() {
		now = time.Unix(1700000000, 0)
	}
	switch node.kind {
	case 'd':
		return memInfo{name: name, mode: os.ModeDir | 0o755, modTime: now}
	case 'l':
		return memInfo{name: name, size: int64(len(node.target)), mode: os.ModeSymlink | 0o777, modTime: now}
	default:
		return memInfo{name: name, size: int64(len(node.data)), mode: node.mode, modTime: now}
	}
}

func splitMemPath(p string) []string {
	p = strings.TrimPrefix(cleanMemPath(p), "/")
	if p == "" {
		return nil
	}
	return strings.Split(p, "/")
}

func (f *memFS) realPathLocked(p string) (string, error) {
	remaining := splitMemPath(p)
	resolved := "/"
	hops := 0
	for len(remaining) > 0 {
		segment := remaining[0]
		remaining = remaining[1:]
		switch segment {
		case "", ".":
			continue
		case "..":
			resolved = memParent(resolved)
			continue
		}
		candidate := memJoin(resolved, segment)
		node, ok := f.nodes[candidate]
		if !ok {
			return "", os.ErrNotExist
		}
		if node.kind == 'l' {
			hops++
			if hops > 20 {
				return "", errors.New("too many symlink hops")
			}
			target := node.target
			if strings.HasPrefix(target, "/") {
				resolved = "/"
			}
			remaining = append(splitMemPath(target), remaining...)
			continue
		}
		resolved = candidate
	}
	if _, ok := f.nodes[resolved]; !ok {
		return "", os.ErrNotExist
	}
	return resolved, nil
}

func (f *memFS) RealPath(p string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.realPathLocked(p)
}

func (f *memFS) Lstat(p string) (os.FileInfo, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.lstatLocked(p)
}

func (f *memFS) Stat(p string) (os.FileInfo, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	realPath, err := f.realPathLocked(p)
	if err != nil {
		return nil, err
	}
	return f.lstatLocked(realPath)
}

func (f *memFS) ReadDir(p string) ([]os.FileInfo, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	realPath, err := f.realPathLocked(p)
	if err != nil {
		return nil, err
	}
	node := f.nodes[realPath]
	if node == nil || node.kind != 'd' {
		return nil, errors.New("not a directory")
	}
	prefix := realPath
	if prefix == "/" {
		prefix = ""
	}
	var entries []os.FileInfo
	for key, child := range f.nodes {
		if key == "/" || key == realPath {
			continue
		}
		if memParent(key) == realPath {
			entries = append(entries, memInfoFor(path.Base(key), child))
		}
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Name() < entries[j].Name() })
	_ = prefix
	return entries, nil
}

func (f *memFS) OpenRead(p string) (remoteFile, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	realPath, err := f.realPathLocked(p)
	if err != nil {
		return nil, err
	}
	node := f.nodes[realPath]
	if node == nil || node.kind != 'f' {
		return nil, os.ErrNotExist
	}
	data := append([]byte(nil), node.data...)
	return &memReadFile{reader: bytes.NewReader(data)}, nil
}

func (f *memFS) OpenWrite(p string, mode os.FileMode, exclusive bool) (remoteFile, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	p = cleanMemPath(p)
	parent := memParent(p)
	parentNode := f.nodes[parent]
	if parentNode == nil || parentNode.kind != 'd' {
		return nil, os.ErrNotExist
	}
	if existing, ok := f.nodes[p]; ok {
		if exclusive {
			return nil, os.ErrExist
		}
		if existing.kind != 'f' {
			return nil, errors.New("not a regular file")
		}
		f.nodes[p] = &memNode{kind: 'f', mode: mode, modTime: time.Now()}
	} else {
		f.nodes[p] = &memNode{kind: 'f', mode: mode, modTime: time.Now()}
	}
	return &memWriteFile{fs: f, path: p, mode: mode}, nil
}

func (f *memFS) Mkdir(p string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	p = cleanMemPath(p)
	parent := f.nodes[memParent(p)]
	if parent == nil || parent.kind != 'd' {
		return os.ErrNotExist
	}
	if _, ok := f.nodes[p]; ok {
		return os.ErrExist
	}
	f.nodes[p] = &memNode{kind: 'd', mode: 0o755, modTime: time.Now()}
	return nil
}

func (f *memFS) RemoveFile(p string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	p = cleanMemPath(p)
	node, ok := f.nodes[p]
	if !ok {
		return os.ErrNotExist
	}
	if node.kind == 'd' {
		return errors.New("is a directory")
	}
	delete(f.nodes, p)
	return nil
}

func (f *memFS) RemoveDirectory(p string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	p = cleanMemPath(p)
	node, ok := f.nodes[p]
	if !ok {
		return os.ErrNotExist
	}
	if node.kind != 'd' {
		return errors.New("not a directory")
	}
	for key := range f.nodes {
		if key != p && memParent(key) == p {
			return errors.New("directory not empty")
		}
	}
	delete(f.nodes, p)
	return nil
}

func (f *memFS) Rename(oldPath, newPath string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	oldPath = cleanMemPath(oldPath)
	newPath = cleanMemPath(newPath)
	node, ok := f.nodes[oldPath]
	if !ok {
		return os.ErrNotExist
	}
	parent := f.nodes[memParent(newPath)]
	if parent == nil || parent.kind != 'd' {
		return os.ErrNotExist
	}
	// Standard SFTP RENAME must fail when the destination already exists.
	if _, exists := f.nodes[newPath]; exists {
		return os.ErrExist
	}
	f.nodes[newPath] = node
	delete(f.nodes, oldPath)
	return nil
}

func (f *memFS) PosixRename(oldPath, newPath string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	oldPath = cleanMemPath(oldPath)
	newPath = cleanMemPath(newPath)
	node, ok := f.nodes[oldPath]
	if !ok {
		return os.ErrNotExist
	}
	parent := f.nodes[memParent(newPath)]
	if parent == nil || parent.kind != 'd' {
		return os.ErrNotExist
	}
	delete(f.nodes, newPath)
	f.nodes[newPath] = node
	delete(f.nodes, oldPath)
	return nil
}

func (f *memFS) hasUploadTemps() bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	for key := range f.nodes {
		if strings.Contains(key, ".pantheon-upload-") {
			return true
		}
	}
	return false
}

func (f *memFS) readFile(p string) (string, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	node, ok := f.nodes[cleanMemPath(p)]
	if !ok || node.kind != 'f' {
		return "", false
	}
	return string(node.data), true
}

type memReadFile struct {
	reader *bytes.Reader
}

func (f *memReadFile) Read(p []byte) (int, error) { return f.reader.Read(p) }
func (f *memReadFile) Write(p []byte) (int, error) {
	return 0, errors.New("read only")
}
func (f *memReadFile) Close() error            { return nil }
func (f *memReadFile) Chmod(os.FileMode) error { return nil }

var _ io.ReadCloser = (*memReadFile)(nil)

type memWriteFile struct {
	fs     *memFS
	path   string
	mode   os.FileMode
	buf    bytes.Buffer
	closed bool
}

func (f *memWriteFile) Read(p []byte) (int, error) {
	return 0, errors.New("write only")
}

func (f *memWriteFile) Write(p []byte) (int, error) {
	return f.buf.Write(p)
}

func (f *memWriteFile) Close() error {
	if f.closed {
		return nil
	}
	f.closed = true
	f.fs.mu.Lock()
	defer f.fs.mu.Unlock()
	node := f.fs.nodes[f.path]
	if node == nil {
		return os.ErrNotExist
	}
	node.data = append([]byte(nil), f.buf.Bytes()...)
	node.mode = f.mode
	node.modTime = time.Now()
	return nil
}

func (f *memWriteFile) Chmod(mode os.FileMode) error {
	f.mode = mode
	return nil
}
