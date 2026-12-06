package deploy

import (
	"errors"
	"fmt"
	"net/url"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"unicode"

	"gorm.io/datatypes"
)

const pkgDirVar = "$PKG_DIR"

// fixedTemplateCodes lists every template code the deploy package accepts.
// TestFixedTemplateAssetCoverage requires FixedTemplateAssets to describe all
// of them, so a new template cannot ship without an install-asset decision.
func fixedTemplateCodes() []string {
	return []string{
		TemplateCodeNginxSystemd,
		TemplateCodeMySQLSystemd,
		TemplateCodeRedisSystemd,
		TemplateCodeMinIOSystemd,
		TemplateCodeHarborOffline,
		TemplateCodeJDKSystemd,
		TemplateCodePrometheusSystemd,
	}
}

func validateFixedTemplateDefinition(templateCode string) error {
	code := strings.TrimSpace(templateCode)
	if code == "" {
		return nil
	}
	for _, known := range fixedTemplateCodes() {
		if code == known {
			return nil
		}
	}
	return errors.New("deploypackage.template_invalid")
}

func validateFixedTemplateParams(templateCode string, templateParams map[string]any) error {
	if err := validateFixedTemplateValues(templateCode, templateParams); err != nil {
		return err
	}
	action := normalizeTaskAction(anyToString(templateParams["action"]))
	if action == "" {
		action = TaskActionInstall
	}
	switch strings.TrimSpace(templateCode) {
	case TemplateCodeNginxSystemd:
		return requireTemplateParamsForAction(action, templateParams, "installRoot", "serviceName")
	case TemplateCodeMySQLSystemd:
		return requireTemplateParamsForAction(action, templateParams, "installRoot", "dataRoot", "serviceName", "port", "rootPassword")
	case TemplateCodeRedisSystemd:
		return requireTemplateParamsForAction(action, templateParams, "installRoot", "dataRoot", "serviceName", "port")
	case TemplateCodeMinIOSystemd:
		return requireTemplateParamsForAction(action, templateParams, "installRoot", "dataRoot", "serviceName", "apiPort", "consolePort", "rootUser", "rootPassword")
	case TemplateCodeHarborOffline:
		return requireTemplateParamsForAction(action, templateParams, "installRoot", "dataRoot", "hostname", "httpPort", "adminPassword")
	case TemplateCodeJDKSystemd:
		return requireTemplateParamsForAction(action, templateParams, "installRoot", "serviceName")
	case TemplateCodePrometheusSystemd:
		return requireTemplateParamsForAction(action, templateParams, "installRoot", "dataRoot", "serviceName", "webPort", "storageRetentionPolicy")
	default:
		return nil
	}
}

func requireTemplateParamsForAction(action string, templateParams map[string]any, keys ...string) error {
	if action == TaskActionUninstall {
		return nil
	}
	for _, key := range keys {
		if strings.TrimSpace(anyToString(templateParams[key])) == "" {
			return errors.New(errDeployTaskTemplateParamsInvalid)
		}
	}
	return nil
}

// validateFixedTemplateValues is the single shared safety gate for every
// non-secret, user-controlled field a fixed template interpolates into a
// shell command. It runs at create/preview validation and again at render
// time so a persisted or imported record cannot reach an executable script.
// Passwords deliberately stay opaque: they are transported with shell-safe
// quoting (see shellQuoteSingle and the redis/harbor structural checks) and
// are never denied by scanning their content here.
func validateFixedTemplateValues(templateCode string, templateParams map[string]any) error {
	// JDK's free-text metadata is joined into the ExecStart command line;
	// keep the existing per-field validators shared so create/preview and
	// render reject the same inputs (only when the field is provided).
	switch strings.TrimSpace(templateCode) {
	case TemplateCodeJDKSystemd:
		if err := validateFixedJDKParams(
			templateParamString(templateParams, "installRoot", "/data/jdk"),
			templateParamString(templateParams, "serviceName", "jdk"),
			templateParamString(templateParams, "javaOpts", ""),
			templateParamString(templateParams, "mainClass", ""),
			templateParamString(templateParams, "appArgs", ""),
		); err != nil {
			return err
		}
	}
	// Paths are echoed into mkdir/rm/rsync/tar lines and uninstall rm -rf roots.
	for _, key := range []string{"installRoot", "dataRoot"} {
		if value := templateParamString(templateParams, key, ""); value != "" {
			if err := validateFixedPathValue(value); err != nil {
				return err
			}
		}
	}
	if action := normalizeTaskAction(anyToString(templateParams["action"])); action == TaskActionUninstall {
		for _, key := range []string{"installRoot", "dataRoot"} {
			if value := templateParamString(templateParams, key, ""); value != "" {
				if err := validateFixedUninstallRoot(value); err != nil {
					return err
				}
			}
		}
	}
	// systemd identifiers are interpolated into unit file names, systemctl and
	// heredoc lines; a confined charset plus bounded length keeps them tame.
	for _, key := range []string{"serviceName", "rootUser"} {
		if value := templateParamString(templateParams, key, ""); value != "" {
			if err := validateFixedServiceName(value); err != nil {
				return err
			}
		}
	}
	// Ports appear as --address/:, :, and service ExecStart suffixes.
	for _, key := range []string{"port", "apiPort", "consolePort", "httpPort", "webPort"} {
		if value := templateParamString(templateParams, key, ""); value != "" {
			if err := validateFixedPortValue(value); err != nil {
				return err
			}
		}
	}
	// Harbor hostname is written into harbor.yml; nginx/redis/mysql versions
	// build download URLs and script literals.
	if value := templateParamString(templateParams, "hostname", ""); value != "" {
		if err := validateFixedHostname(value); err != nil {
			return err
		}
	}
	if value := templateParamString(templateParams, "version", ""); value != "" {
		if err := validateFixedVersionToken(value); err != nil {
			return err
		}
	}
	// Prometheus storage retention and scrape config path.
	if value := templateParamString(templateParams, "scrapeConfigFile", ""); value != "" {
		if err := validateFixedPathValue(value); err != nil {
			return err
		}
	}
	if value := templateParamString(templateParams, "storageRetentionPolicy", ""); value != "" {
		if err := validateFixedTokenList(value); err != nil {
			return err
		}
	}
	return nil
}

// fixedDangerousUninstallRoots are paths that must never be passed to
// rm -rf by a fixed-template uninstall, even when explicitly configured.
var fixedDangerousUninstallRoots = []string{
	"/", "/bin", "/boot", "/dev", "/etc", "/home", "/lib", "/lib64", "/opt",
	"/proc", "/root", "/run", "/sbin", "/srv", "/sys", "/tmp", "/usr",
	"/usr/local", "/var",
}

func validateFixedUninstallRoot(value string) error {
	// Scripts run on Linux even when the server is built on Windows. Compare
	// POSIX-equivalent roots so repeated separators cannot bypass the denylist.
	cleaned := path.Clean(strings.TrimRight(filepath.ToSlash(value), "/ "))
	if cleaned == "." {
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	for _, root := range fixedDangerousUninstallRoots {
		if cleaned == root {
			return errors.New(errDeployTaskTemplateParamsInvalid)
		}
	}
	return nil
}

func validateFixedPortValue(value string) error {
	if value == "" || len(value) > 5 {
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	port, err := strconv.Atoi(value)
	if err != nil || port < 1 || port > 65535 {
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	return nil
}

func validateFixedHostname(value string) error {
	if value == "" || len(value) > 253 {
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	for _, r := range value {
		if isFixedAlphaNum(r) || strings.ContainsRune(".-_", r) {
			continue
		}
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	return nil
}

func validateFixedVersionToken(value string) error {
	if value == "" || len(value) > 64 {
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	for _, r := range value {
		// Semver build metadata (1.0.0+build.5) is valid package metadata.
		if isFixedAlphaNum(r) || strings.ContainsRune(".-_+", r) {
			continue
		}
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	return nil
}

func renderFixedTemplateScript(pkg DeployPackage, task DeployTask) (string, error) {
	// Defense in depth: re-validate the parameter values at render time so a
	// persisted or imported record cannot reach an executable script either.
	params := decodeJSONMap(task.TemplateParams)
	// task.Action is authoritative at render time; parameter maps on older
	// rows may not carry an action, so validate against the effective one.
	validationParams := params
	if action := normalizeTaskAction(task.Action); action != "" {
		validationParams = cloneDeployConfig(params)
		validationParams["action"] = action
	}
	if err := validateFixedTemplateValues(strings.TrimSpace(pkg.TemplateCode), validationParams); err != nil {
		return "", err
	}
	// Package version is package metadata rather than a task parameter, but
	// MySQL and the Redis fallback interpolate it into shell literals. Keep it
	// in the same render gate so older package rows are covered too.
	if version := strings.TrimSpace(pkg.Version); version != "" {
		if err := validateFixedVersionToken(version); err != nil {
			return "", err
		}
	}
	switch strings.TrimSpace(pkg.TemplateCode) {
	case TemplateCodeNginxSystemd:
		return renderNginxSystemdScript(pkg, task)
	case TemplateCodeMySQLSystemd:
		return renderMySQLSystemdScript(pkg, task)
	case TemplateCodeRedisSystemd:
		return renderRedisSystemdScript(pkg, task)
	case TemplateCodeMinIOSystemd:
		return renderMinIOSystemdScript(pkg, task)
	case TemplateCodeHarborOffline:
		return renderHarborOfflineScript(pkg, task)
	case TemplateCodeJDKSystemd:
		return renderJDKSystemdScript(pkg, task)
	case TemplateCodePrometheusSystemd:
		return renderPrometheusSystemdScript(pkg, task)
	default:
		return "", errors.New(errDeployTaskTemplateInvalid)
	}
}

func buildServiceStopAndDrainScript(serviceName, processPattern string) string {
	serviceName = strings.TrimSpace(serviceName)
	processPattern = strings.TrimSpace(processPattern)
	lines := []string{
		`if command -v systemctl >/dev/null 2>&1; then`,
		fmt.Sprintf(`  systemctl stop %q >/dev/null 2>&1 || true`, serviceName),
		`fi`,
	}
	if processPattern != "" {
		lines = append(lines,
			`if command -v pgrep >/dev/null 2>&1; then`,
			fmt.Sprintf(`  for _ in 1 2 3 4 5; do`),
			fmt.Sprintf(`    if ! pgrep -f %q >/dev/null 2>&1; then`, processPattern),
			`      break`,
			`    fi`,
			fmt.Sprintf(`    pkill -f %q >/dev/null 2>&1 || true`, processPattern),
			`    sleep 1`,
			`  done`,
			`fi`,
		)
	}
	return strings.Join(lines, "\n")
}

func renderMySQLSystemdScript(pkg DeployPackage, task DeployTask) (string, error) {
	params := decodeJSONMap(task.TemplateParams)
	action := normalizeTaskAction(task.Action)
	installRoot := templateParamString(params, "installRoot", "/data/mysql")
	dataRoot := templateParamString(params, "dataRoot", filepath.ToSlash(filepath.Join(installRoot, "data")))
	serviceName := templateParamString(params, "serviceName", "mysqld")
	port := templateParamString(params, "port", "3306")
	rootPassword := templateParamString(params, "rootPassword", "")
	if action != TaskActionUninstall && (strings.TrimSpace(rootPassword) == "" || strings.ContainsAny(rootPassword, "\r\n\x00")) {
		return "", errors.New(errDeployTaskTemplateParamsInvalid)
	}
	if action == TaskActionUninstall {
		return fmt.Sprintf(`set -e
SERVICE_NAME="%s"
INSTALL_ROOT="%s"
DATA_ROOT="%s"
systemctl stop "${SERVICE_NAME}" || true
systemctl disable "${SERVICE_NAME}" || true
rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
rm -rf "$INSTALL_ROOT" "$DATA_ROOT"
id mysql >/dev/null 2>&1 && userdel mysql || true
getent group mysql >/dev/null 2>&1 && groupdel mysql || true
echo "MySQL uninstall completed"
`, serviceName, installRoot, dataRoot), nil
	}
	archiveName, downloadScript, err := buildSourceFetchScript(pkg, "", pkgDirVar)
	if err != nil {
		return "", err
	}
	// FZ-02: the password is transported as a POSIX single-quoted token so its
	// value can never break out into shell syntax.
	return fmt.Sprintf(`set -e
MYSQL_VERSION="%s"
INSTALL_ROOT="%s"
DATA_ROOT="%s"
SERVICE_NAME="%s"
MYSQL_PORT="%s"
ROOT_PASSWORD=%s
PKG_DIR="/tmp/mysql-${MYSQL_VERSION}"
STAGE_DIR="$PKG_DIR/stage"
ARCHIVE_NAME="%s"
mkdir -p "$PKG_DIR" "$STAGE_DIR" "$INSTALL_ROOT" "$DATA_ROOT"
%s
%s
rm -rf "$STAGE_DIR"/*
tar -xf "$PKG_DIR/$ARCHIVE_NAME" -C "$STAGE_DIR"
SRC_DIR="$(find "$STAGE_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
if [ -z "$SRC_DIR" ]; then
  SRC_DIR="$STAGE_DIR"
fi
if command -v apt-get >/dev/null 2>&1; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y libaio1 libncurses5 xz-utils rsync
elif command -v yum >/dev/null 2>&1; then
  yum install -y libaio ncurses-compat-libs xz rsync
fi
getent group mysql >/dev/null 2>&1 || groupadd mysql
id mysql >/dev/null 2>&1 || useradd --system --gid mysql --home-dir "$INSTALL_ROOT" --shell /sbin/nologin mysql
rsync -a --delete "$SRC_DIR"/ "$INSTALL_ROOT"/
mkdir -p "$INSTALL_ROOT/conf" "$INSTALL_ROOT/run" "$INSTALL_ROOT/logs" "$DATA_ROOT"
cat > "$INSTALL_ROOT/conf/my.cnf" <<EOF
[mysqld]
basedir=%s
datadir=%s
socket=%s/run/mysql.sock
pid-file=%s/run/mysql.pid
port=%s
user=mysql
log-error=%s/logs/error.log
bind-address=0.0.0.0
symbolic-links=0
EOF
chown -R mysql:mysql "$INSTALL_ROOT" "$DATA_ROOT"
if [ ! -d "$DATA_ROOT/mysql" ]; then
  "$INSTALL_ROOT/bin/mysqld" --defaults-file="$INSTALL_ROOT/conf/my.cnf" --initialize-insecure --user=mysql
fi
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=MySQL Server
After=network.target

[Service]
Type=simple
User=mysql
Group=mysql
ExecStart=%s/bin/mysqld --defaults-file=%s/conf/my.cnf
LimitNOFILE=65535
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"
sleep 8
"$INSTALL_ROOT/bin/mysqladmin" --protocol=socket --socket="$INSTALL_ROOT/run/mysql.sock" -uroot password "$ROOT_PASSWORD" >/dev/null 2>&1 || true
systemctl status "${SERVICE_NAME}" --no-pager
echo "MySQL installed at $INSTALL_ROOT"
`, pkg.Version, installRoot, dataRoot, serviceName, port, shellQuoteSingle(rootPassword), archiveName, downloadScript, buildServiceStopAndDrainScript(serviceName, filepath.ToSlash(filepath.Join(installRoot, "bin", "mysqld"))), installRoot, dataRoot, installRoot, installRoot, port, installRoot, installRoot, installRoot), nil
}

func renderRedisSystemdScript(pkg DeployPackage, task DeployTask) (string, error) {
	params := decodeJSONMap(task.TemplateParams)
	action := normalizeTaskAction(task.Action)
	installRoot := templateParamString(params, "installRoot", "/data/redis")
	dataRoot := templateParamString(params, "dataRoot", filepath.ToSlash(filepath.Join(installRoot, "data")))
	serviceName := templateParamString(params, "serviceName", "redis")
	port := templateParamString(params, "port", "6379")
	requirePassword := templateParamString(params, "requirePassword", "")
	// The version is a task-level variable (templateParams.version) so the same
	// template can install any redis release; pkg.Version is only the fallback.
	version := templateParamString(params, "version", pkg.Version)
	if action == TaskActionUninstall {
		return fmt.Sprintf(`set -e
SERVICE_NAME="%s"
INSTALL_ROOT="%s"
DATA_ROOT="%s"
systemctl stop "${SERVICE_NAME}" || true
systemctl disable "${SERVICE_NAME}" || true
rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
rm -rf "$INSTALL_ROOT" "$DATA_ROOT"
id redis >/dev/null 2>&1 && userdel redis || true
echo "Redis uninstall completed"
`, serviceName, installRoot, dataRoot), nil
	}
	archiveName, downloadScript, err := buildSourceFetchScript(pkg, fmt.Sprintf("https://download.redis.io/releases/redis-%s.tar.gz", version), pkgDirVar)
	if err != nil {
		return "", err
	}
	// Shell quoting and redis.conf quoting are separate boundaries. Transport
	// passwords opaquely, then quote the config token so quotes/backslashes are
	// retained by Redis instead of changing its configuration syntax.
	passwordInit := ""
	authConfWrite := ""
	if requirePassword != "" {
		if strings.ContainsAny(requirePassword, " \t\n\r\x00") {
			return "", errors.New(errDeployTaskTemplateParamsInvalid)
		}
		configPassword := "\"" + strings.NewReplacer("\\", "\\\\", "\"", "\\\"").Replace(requirePassword) + "\""
		passwordInit = fmt.Sprintf("REDIS_PASSWORD=%s\nREDIS_CONFIG_PASSWORD=%s\n",
			shellQuoteSingle(requirePassword), shellQuoteSingle(configPassword))
		authConfWrite = `if [ -n "$REDIS_PASSWORD" ]; then
  printf 'requirepass %s\nmasterauth %s\n' "$REDIS_CONFIG_PASSWORD" "$REDIS_CONFIG_PASSWORD" >> "$INSTALL_ROOT/conf/redis.conf"
fi
`
	}
	return fmt.Sprintf(`set -e
REDIS_VERSION="%s"
INSTALL_ROOT="%s"
DATA_ROOT="%s"
SERVICE_NAME="%s"
REDIS_PORT="%s"
PKG_DIR="/tmp/redis-${REDIS_VERSION}"
STAGE_DIR="$PKG_DIR/stage"
ARCHIVE_NAME="%s"
%s
mkdir -p "$PKG_DIR" "$STAGE_DIR" "$INSTALL_ROOT/bin" "$INSTALL_ROOT/conf" "$INSTALL_ROOT/logs" "$DATA_ROOT"
%s
%s
rm -rf "$STAGE_DIR"/*
tar -xf "$PKG_DIR/$ARCHIVE_NAME" -C "$STAGE_DIR"
SRC_DIR="$(find "$STAGE_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
if command -v apt-get >/dev/null 2>&1; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y build-essential tcl
elif command -v yum >/dev/null 2>&1; then
  yum groupinstall -y "Development Tools" || yum install -y gcc make
fi
cd "$SRC_DIR"
make -j"$(nproc)"
cp src/redis-server src/redis-cli src/redis-benchmark "$INSTALL_ROOT/bin/"
id redis >/dev/null 2>&1 || useradd --system --home-dir "$INSTALL_ROOT" --shell /sbin/nologin redis
cat > "$INSTALL_ROOT/conf/redis.conf" <<EOF
bind 0.0.0.0
port %s
dir %s
logfile %s/logs/redis.log
daemonize no
appendonly yes
protected-mode no
EOF
%s
chown -R redis:redis "$INSTALL_ROOT" "$DATA_ROOT"
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Redis In-Memory Data Store
After=network.target

[Service]
Type=simple
User=redis
Group=redis
ExecStart=%s/bin/redis-server %s/conf/redis.conf
Restart=always

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"
systemctl status "${SERVICE_NAME}" --no-pager
rm -rf "$PKG_DIR"
echo "Redis installed at $INSTALL_ROOT"
`, version, installRoot, dataRoot, serviceName, port, archiveName, passwordInit, downloadScript, buildServiceStopAndDrainScript(serviceName, filepath.ToSlash(filepath.Join(installRoot, "bin", "redis-server"))), port, dataRoot, installRoot, authConfWrite, installRoot, installRoot), nil
}

func renderMinIOSystemdScript(pkg DeployPackage, task DeployTask) (string, error) {
	params := decodeJSONMap(task.TemplateParams)
	action := normalizeTaskAction(task.Action)
	installRoot := templateParamString(params, "installRoot", "/data/minio")
	dataRoot := templateParamString(params, "dataRoot", filepath.ToSlash(filepath.Join(installRoot, "data")))
	serviceName := templateParamString(params, "serviceName", "minio")
	apiPort := templateParamString(params, "apiPort", "9000")
	consolePort := templateParamString(params, "consolePort", "9001")
	rootUser := templateParamString(params, "rootUser", "minioadmin")
	rootPassword := templateParamString(params, "rootPassword", "")
	if action != TaskActionUninstall && (strings.TrimSpace(rootPassword) == "" || strings.ContainsAny(rootPassword, "\r\n\x00")) {
		return "", errors.New(errDeployTaskTemplateParamsInvalid)
	}
	if action == TaskActionUninstall {
		return fmt.Sprintf(`set -e
SERVICE_NAME="%s"
INSTALL_ROOT="%s"
DATA_ROOT="%s"
systemctl stop "${SERVICE_NAME}" || true
systemctl disable "${SERVICE_NAME}" || true
rm -f "/etc/systemd/system/${SERVICE_NAME}.service" "/etc/default/${SERVICE_NAME}"
systemctl daemon-reload
rm -rf "$INSTALL_ROOT" "$DATA_ROOT"
id minio >/dev/null 2>&1 && userdel minio || true
echo "MinIO uninstall completed"
`, serviceName, installRoot, dataRoot), nil
	}
	archiveName, downloadScript, err := buildSourceFetchScript(pkg, "https://dl.minio.org.cn/server/minio/release/linux-amd64/minio", pkgDirVar)
	if err != nil {
		return "", err
	}
	extractScript := minioArtifactInstallScript(archiveName)
	envEscapedPassword := strings.NewReplacer(`\`, `\\`, `"`, `\"`, `$`, `\$`, "`", "\\`").Replace(rootPassword)
	return fmt.Sprintf(`set -e
INSTALL_ROOT="%s"
DATA_ROOT="%s"
SERVICE_NAME="%s"
API_PORT="%s"
CONSOLE_PORT="%s"
ROOT_USER="%s"
ROOT_PASSWORD=%s
ROOT_PASSWORD_ENV=%s
PKG_DIR="/tmp/%s"
ARCHIVE_NAME="%s"
mkdir -p "$PKG_DIR" "$INSTALL_ROOT/bin" "$DATA_ROOT"
%s
%s
%s
id minio >/dev/null 2>&1 || useradd --system --home-dir "$INSTALL_ROOT" --shell /sbin/nologin minio
cat > "/etc/default/${SERVICE_NAME}" <<EOF
MINIO_ROOT_USER="$ROOT_USER"
MINIO_ROOT_PASSWORD="$ROOT_PASSWORD_ENV"
MINIO_VOLUMES=%s
MINIO_OPTS=--address :%s --console-address :%s
EOF
chmod 0600 "/etc/default/${SERVICE_NAME}"
chown -R minio:minio "$INSTALL_ROOT" "$DATA_ROOT"
chmod +x "$INSTALL_ROOT/bin/minio"
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=MinIO Object Storage
After=network.target

[Service]
User=minio
Group=minio
EnvironmentFile=/etc/default/%s
ExecStart=%s/bin/minio server $MINIO_VOLUMES $MINIO_OPTS
Restart=always
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"
systemctl status "${SERVICE_NAME}" --no-pager
rm -rf "$PKG_DIR"
echo "MinIO installed at $INSTALL_ROOT"
`, installRoot, dataRoot, serviceName, apiPort, consolePort, rootUser, shellQuoteSingle(rootPassword), shellQuoteSingle(envEscapedPassword), serviceName, archiveName, downloadScript, extractScript, buildServiceStopAndDrainScript(serviceName, filepath.ToSlash(filepath.Join(installRoot, "bin", "minio"))), dataRoot, apiPort, consolePort, serviceName, installRoot), nil
}

func renderHarborOfflineScript(pkg DeployPackage, task DeployTask) (string, error) {
	params := decodeJSONMap(task.TemplateParams)
	action := normalizeTaskAction(task.Action)
	installRoot := templateParamString(params, "installRoot", "/data/harbor")
	dataRoot := templateParamString(params, "dataRoot", filepath.ToSlash(filepath.Join(installRoot, "data")))
	hostname := templateParamString(params, "hostname", "")
	httpPort := templateParamString(params, "httpPort", "8088")
	adminPassword := templateParamString(params, "adminPassword", "")
	if action != TaskActionUninstall && (hostname == "" || adminPassword == "") {
		return "", errors.New(errDeployTaskTemplateParamsInvalid)
	}
	if action == TaskActionUninstall {
		return fmt.Sprintf(`set -e
INSTALL_ROOT="%s"
DATA_ROOT="%s"
if [ -f "$INSTALL_ROOT/installer/docker-compose.yml" ]; then
  (cd "$INSTALL_ROOT/installer" && (docker compose down -v || docker-compose down -v || true))
fi
rm -rf "$INSTALL_ROOT" "$DATA_ROOT"
echo "Harbor uninstall completed"
`, installRoot, dataRoot), nil
	}
	archiveName, downloadScript, err := buildSourceFetchScript(pkg, "", pkgDirVar)
	if err != nil {
		return "", err
	}
	// FZ-02: the admin password must survive YAML single-quoted transport in
	// harbor.yml, so single quotes and line breaks cannot be part of the value.
	if strings.ContainsAny(adminPassword, "'\r\n") {
		return "", errors.New(errDeployTaskTemplateParamsInvalid)
	}
	return fmt.Sprintf(`set -e
INSTALL_ROOT="%s"
DATA_ROOT="%s"
HARBOR_HOSTNAME="%s"
HTTP_PORT="%s"
ADMIN_PASSWORD=%s
PKG_DIR="/tmp/harbor-installer"
ARCHIVE_NAME="%s"
mkdir -p "$PKG_DIR" "$INSTALL_ROOT" "$DATA_ROOT" "$INSTALL_ROOT/logs"
%s
rm -rf "$INSTALL_ROOT/installer"
mkdir -p "$INSTALL_ROOT/installer"
tar -xf "$PKG_DIR/$ARCHIVE_NAME" -C "$INSTALL_ROOT/installer" --strip-components=1
command -v docker >/dev/null 2>&1
(docker compose version >/dev/null 2>&1 || docker-compose version >/dev/null 2>&1)
cat > "$INSTALL_ROOT/installer/harbor.yml" <<EOF
hostname: $HARBOR_HOSTNAME
http:
  port: $HTTP_PORT
harbor_admin_password: '$ADMIN_PASSWORD'
data_volume: %s
log:
  level: info
  local:
    location: %s/logs
EOF
cd "$INSTALL_ROOT/installer"
./install.sh
echo "Harbor installed at $INSTALL_ROOT"
`, installRoot, dataRoot, hostname, httpPort, shellQuoteSingle(adminPassword), archiveName, downloadScript, dataRoot, installRoot), nil
}

func buildSourceFetchScript(pkg DeployPackage, fallbackURL string, targetDirExpr string) (string, string, error) {
	artifactName := strings.TrimSpace(pkg.SourceFileName)
	if artifactName == "" {
		if fallbackURL != "" {
			artifactName = filepath.Base(fallbackURL)
		} else {
			return "", "", errors.New(errDeployTaskPackageSourceMissing)
		}
	}
	if err := validateDeployArtifactName(artifactName); err != nil {
		return "", "", err
	}
	if strings.TrimSpace(pkg.SourceObjectKey) != "" || strings.TrimSpace(pkg.SourceURL) != "" {
		if strings.TrimSpace(pkg.SourceURL) == "" {
			return "", "", errors.New(errDeployTaskPackageSourceMissing)
		}
		if err := validateDeploySourceURL(pkg.SourceURL); err != nil {
			return "", "", err
		}
		return artifactName, fmt.Sprintf(`SOURCE_URL=%s
curl --connect-timeout 15 --max-time 300 --retry 2 --retry-delay 2 -fsSL -o %s/%s -- "$SOURCE_URL"
`, shellQuoteSingle(pkg.SourceURL), targetDirExpr, shellQuoteSingle(artifactName)), nil
	}
	if fallbackURL == "" {
		return "", "", errors.New(errDeployTaskPackageSourceMissing)
	}
	if err := validateDeploySourceURL(fallbackURL); err != nil {
		return "", "", err
	}
	return artifactName, fmt.Sprintf(`curl --connect-timeout 15 --max-time 300 --retry 2 --retry-delay 2 -fsSL -o %s/%s -- %s
`, targetDirExpr, shellQuoteSingle(artifactName), shellQuoteSingle(fallbackURL)), nil
}

func minioArtifactInstallScript(artifactName string) string {
	name := strings.ToLower(strings.TrimSpace(artifactName))
	if strings.HasSuffix(name, ".tar.gz") || strings.HasSuffix(name, ".tgz") || strings.HasSuffix(name, ".tar") || strings.HasSuffix(name, ".tar.xz") {
		return `rm -rf "$PKG_DIR/extract"
mkdir -p "$PKG_DIR/extract"
tar -xf "$PKG_DIR/$ARCHIVE_NAME" -C "$PKG_DIR/extract"
cp "$(find "$PKG_DIR/extract" -type f -name minio | head -n 1)" "$INSTALL_ROOT/bin/minio"
`
	}
	if strings.HasSuffix(name, ".zip") {
		return `rm -rf "$PKG_DIR/extract"
mkdir -p "$PKG_DIR/extract"
unzip -o "$PKG_DIR/$ARCHIVE_NAME" -d "$PKG_DIR/extract"
cp "$(find "$PKG_DIR/extract" -type f -name minio | head -n 1)" "$INSTALL_ROOT/bin/minio"
`
	}
	return `cp "$PKG_DIR/$ARCHIVE_NAME" "$INSTALL_ROOT/bin/minio"
`
}

func renderJDKSystemdScript(pkg DeployPackage, task DeployTask) (string, error) {
	params := decodeJSONMap(task.TemplateParams)
	action := normalizeTaskAction(task.Action)
	installRoot := templateParamString(params, "installRoot", "/data/jdk")
	serviceName := templateParamString(params, "serviceName", "jdk")
	javaOpts := templateParamString(params, "javaOpts", "-Xms512m -Xmx512m")
	mainClass := templateParamString(params, "mainClass", "")
	appArgs := templateParamString(params, "appArgs", "")
	if err := validateFixedJDKParams(installRoot, serviceName, javaOpts, mainClass, appArgs); err != nil {
		return "", err
	}
	if action == TaskActionUninstall {
		return fmt.Sprintf(`set -e
SERVICE_NAME=%s
INSTALL_ROOT=%s
systemctl stop "${SERVICE_NAME}" || true
systemctl disable "${SERVICE_NAME}" || true
rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
rm -rf "$INSTALL_ROOT"
rm -f "/etc/profile.d/jdk.sh"
echo "JDK uninstall completed"
`, shellQuoteSingle(serviceName), shellQuoteSingle(installRoot)), nil
	}
	archiveName, downloadScript, err := buildSourceFetchScript(pkg, "", pkgDirVar)
	if err != nil {
		return "", err
	}
	if mainClass == "" {
		return fmt.Sprintf(`set -e
INSTALL_ROOT=%s
PKG_DIR="/tmp/jdk-installer"
ARCHIVE_NAME=%s
mkdir -p "$PKG_DIR" "$INSTALL_ROOT"
%s
rm -rf "$PKG_DIR/extract"
mkdir -p "$PKG_DIR/extract"
tar -xf "$PKG_DIR/$ARCHIVE_NAME" -C "$PKG_DIR/extract" --strip-components=1
rsync -a --delete "$PKG_DIR/extract/" "$INSTALL_ROOT/"
chmod +x "$INSTALL_ROOT/bin/java" "$INSTALL_ROOT/bin/javac"
cat > "/etc/profile.d/jdk.sh" <<EOF
export JAVA_HOME=%s
export PATH=\$JAVA_HOME/bin:\$PATH
EOF
source /etc/profile.d/jdk.sh
rm -rf "$PKG_DIR" "$PKG_DIR/extract"
echo "JDK installed at $INSTALL_ROOT"
java -version 2>&1 || true
`, shellQuoteSingle(installRoot), shellQuoteSingle(archiveName), downloadScript, shellQuoteSingle(installRoot)), nil
	}
	mainClassLine := strings.TrimSpace(strings.Join([]string{shellQuoteSingle(mainClass), appArgs}, " "))
	javaCommand := strings.TrimSpace(strings.Join([]string{shellQuoteSingle(filepath.ToSlash(filepath.Join(installRoot, "bin", "java"))), javaOpts, "-cp", shellQuoteSingle(filepath.ToSlash(filepath.Join(installRoot, "lib", "*"))), mainClassLine}, " "))
	return fmt.Sprintf(`set -e
INSTALL_ROOT=%s
SERVICE_NAME=%s
PKG_DIR="/tmp/jdk-installer"
ARCHIVE_NAME=%s
mkdir -p "$PKG_DIR" "$INSTALL_ROOT"
%s
rm -rf "$PKG_DIR/extract"
mkdir -p "$PKG_DIR/extract"
tar -xf "$PKG_DIR/$ARCHIVE_NAME" -C "$PKG_DIR/extract" --strip-components=1
rsync -a --delete "$PKG_DIR/extract/" "$INSTALL_ROOT/"
chmod +x "$INSTALL_ROOT/bin/java" "$INSTALL_ROOT/bin/javac"
cat > "/etc/profile.d/jdk.sh" <<EOF
export JAVA_HOME=%s
export PATH=\$JAVA_HOME/bin:\$PATH
EOF
source /etc/profile.d/jdk.sh
cat > "$INSTALL_ROOT/bin/app.sh" <<'APPEOF'
#!/bin/bash
exec %s "\$@"
APPEOF
chmod +x "$INSTALL_ROOT/bin/app.sh"
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Java Application
After=network.target

[Service]
Type=simple
ExecStart=%s/bin/app.sh
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"
systemctl status "${SERVICE_NAME}" --no-pager
rm -rf "$PKG_DIR" "$PKG_DIR/extract"
echo "JDK installed at $INSTALL_ROOT"
java -version 2>&1 || true
	`, shellQuoteSingle(installRoot), shellQuoteSingle(serviceName), shellQuoteSingle(archiveName), downloadScript, shellQuoteSingle(installRoot), javaCommand, installRoot), nil
}

func renderPrometheusSystemdScript(pkg DeployPackage, task DeployTask) (string, error) {
	params := decodeJSONMap(task.TemplateParams)
	action := normalizeTaskAction(task.Action)
	installRoot := templateParamString(params, "installRoot", "/data/prometheus")
	dataRoot := templateParamString(params, "dataRoot", filepath.ToSlash(filepath.Join(installRoot, "data")))
	serviceName := templateParamString(params, "serviceName", "prometheus")
	webPort := templateParamString(params, "webPort", "9090")
	storageRetentionPolicy := templateParamString(params, "storageRetentionPolicy", "30d")
	scrapeConfigFile := templateParamString(params, "scrapeConfigFile", "")
	if err := validateFixedPrometheusParams(installRoot, dataRoot, serviceName, webPort, storageRetentionPolicy, scrapeConfigFile); err != nil {
		return "", err
	}
	if action == TaskActionUninstall {
		return fmt.Sprintf(`set -e
SERVICE_NAME="%s"
INSTALL_ROOT="%s"
DATA_ROOT="%s"
systemctl stop "${SERVICE_NAME}" || true
systemctl disable "${SERVICE_NAME}" || true
rm -f "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
rm -rf "$INSTALL_ROOT" "$DATA_ROOT"
id prometheus >/dev/null 2>&1 && userdel prometheus || true
echo "Prometheus uninstall completed"
`, serviceName, installRoot, dataRoot), nil
	}
	archiveName, downloadScript, err := buildSourceFetchScript(pkg, "", pkgDirVar)
	if err != nil {
		return "", err
	}
	configFile := filepath.ToSlash(filepath.Join(installRoot, "prometheus.yml"))
	if scrapeConfigFile != "" {
		configFile = scrapeConfigFile
	}
	return fmt.Sprintf(`set -e
INSTALL_ROOT=%s
DATA_ROOT=%s
SERVICE_NAME=%s
WEB_PORT=%s
STORAGE_RETENTION=%s
CONFIG_FILE=%s
PKG_DIR="/tmp/prometheus-installer"
ARCHIVE_NAME=%s
mkdir -p "$PKG_DIR" "$INSTALL_ROOT" "$DATA_ROOT" "$(dirname "$CONFIG_FILE")"
%s
rm -rf "$PKG_DIR/extract"
mkdir -p "$PKG_DIR/extract"
tar -xf "$PKG_DIR/$ARCHIVE_NAME" -C "$PKG_DIR/extract" --strip-components=1
rsync -a --delete "$PKG_DIR/extract/" "$INSTALL_ROOT/"
mkdir -p "$INSTALL_ROOT/bin"
if [ -f "$INSTALL_ROOT/prometheus" ] && [ ! -f "$INSTALL_ROOT/bin/prometheus" ]; then
  cp -f "$INSTALL_ROOT/prometheus" "$INSTALL_ROOT/bin/prometheus"
fi
if [ -f "$INSTALL_ROOT/promtool" ] && [ ! -f "$INSTALL_ROOT/bin/promtool" ]; then
  cp -f "$INSTALL_ROOT/promtool" "$INSTALL_ROOT/bin/promtool"
fi
chmod +x "$INSTALL_ROOT/bin/prometheus" "$INSTALL_ROOT/bin/promtool"
cat > %s <<EOF
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: 'prometheus'
    static_configs:
      - targets: ['localhost:9090']
EOF
id prometheus >/dev/null 2>&1 || useradd --system --home-dir "$INSTALL_ROOT" --shell /sbin/nologin prometheus
chown -R prometheus:prometheus "$INSTALL_ROOT" "$DATA_ROOT"
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Prometheus Monitoring System
After=network.target

[Service]
Type=simple
User=prometheus
Group=prometheus
ExecStart=%s/bin/prometheus \
  --config.file=%s \
  --storage.tsdb.path=%s \
  --storage.tsdb.retention.time=%s \
  --web.listen-address=:%s \
  --web.enable-lifecycle
Restart=always
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"
systemctl status "${SERVICE_NAME}" --no-pager
rm -rf "$PKG_DIR" "$PKG_DIR/extract"
echo "Prometheus installed at $INSTALL_ROOT, listening on port %s"
`, shellQuoteSingle(installRoot), shellQuoteSingle(dataRoot), shellQuoteSingle(serviceName), shellQuoteSingle(webPort), shellQuoteSingle(storageRetentionPolicy), shellQuoteSingle(configFile), shellQuoteSingle(archiveName), downloadScript, shellQuoteSingle(configFile), installRoot, configFile, dataRoot, storageRetentionPolicy, webPort, webPort), nil
}

func validateDeployArtifactName(value string) error {
	if value == "" || len(value) > 255 || filepath.Base(value) != value {
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	for _, r := range value {
		if unicode.IsControl(r) || unicode.IsSpace(r) || strings.ContainsRune("'\"$`;&|<>\\/(){}[]", r) {
			return errors.New(errDeployTaskTemplateParamsInvalid)
		}
	}
	return nil
}

func validateDeployPackageSource(fileName, sourceURL string) error {
	if strings.TrimSpace(fileName) != "" {
		if err := validateDeployArtifactName(strings.TrimSpace(fileName)); err != nil {
			return err
		}
	}
	if strings.TrimSpace(sourceURL) != "" {
		if err := validateDeploySourceURL(strings.TrimSpace(sourceURL)); err != nil {
			return err
		}
	}
	return nil
}

func validateDeploySourceURL(value string) error {
	trimmed := strings.TrimSpace(value)
	if trimmed == "" {
		return errors.New(errDeployTaskPackageSourceMissing)
	}
	for _, r := range trimmed {
		if unicode.IsControl(r) || unicode.IsSpace(r) {
			return errors.New(errDeployTaskTemplateParamsInvalid)
		}
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed == nil || strings.TrimSpace(parsed.Host) == "" {
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	switch strings.ToLower(parsed.Scheme) {
	case "http", "https":
		return nil
	default:
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
}

func validateFixedPathValue(value string) error {
	if value == "" || !strings.HasPrefix(value, "/") || len(value) > 240 {
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	for _, segment := range strings.Split(value, "/") {
		if segment == "." || segment == ".." {
			return errors.New(errDeployTaskTemplateParamsInvalid)
		}
	}
	for _, r := range value {
		if unicode.IsControl(r) || unicode.IsSpace(r) || strings.ContainsRune("'\"$`;&|<>\\(){}[]", r) {
			return errors.New(errDeployTaskTemplateParamsInvalid)
		}
	}
	return nil
}

// isFixedAlphaNum reports whether r is an ASCII letter or digit; the
// fixed-template field validators combine it with a punctuation set.
func isFixedAlphaNum(r rune) bool {
	return r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9'
}

func isFixedServiceNameChar(r rune) bool {
	return isFixedAlphaNum(r) || strings.ContainsRune("_.@-", r)
}

func isFixedTokenChar(r rune) bool {
	return isFixedAlphaNum(r) || strings.ContainsRune("_+=:.,/-", r)
}

func isFixedClassNameChar(r rune) bool {
	return isFixedAlphaNum(r) || strings.ContainsRune("_.$", r)
}

func validateFixedServiceName(value string) error {
	if value == "" || len(value) > 64 {
		return errors.New(errDeployTaskTemplateParamsInvalid)
	}
	for _, r := range value {
		if !isFixedServiceNameChar(r) {
			return errors.New(errDeployTaskTemplateParamsInvalid)
		}
	}
	return nil
}

func validateFixedTokenList(value string) error {
	for _, r := range value {
		if r == ' ' {
			continue
		}
		if unicode.IsSpace(r) || !isFixedTokenChar(r) {
			return errors.New(errDeployTaskTemplateParamsInvalid)
		}
	}
	return nil
}

func validateFixedJDKParams(installRoot, serviceName, javaOpts, mainClass, appArgs string) error {
	if err := validateFixedPathValue(installRoot); err != nil {
		return err
	}
	if err := validateFixedServiceName(serviceName); err != nil {
		return err
	}
	if err := validateFixedTokenList(javaOpts); err != nil {
		return err
	}
	if mainClass != "" {
		for _, r := range mainClass {
			if !isFixedClassNameChar(r) {
				return errors.New(errDeployTaskTemplateParamsInvalid)
			}
		}
		if err := validateFixedTokenList(appArgs); err != nil {
			return err
		}
	}
	return nil
}

func validateFixedPrometheusParams(installRoot, dataRoot, serviceName, webPort, retention, configFile string) error {
	for _, value := range []string{installRoot, dataRoot} {
		if err := validateFixedPathValue(value); err != nil {
			return err
		}
	}
	if configFile != "" {
		if err := validateFixedPathValue(configFile); err != nil {
			return err
		}
	}
	if err := validateFixedServiceName(serviceName); err != nil {
		return err
	}
	if err := validateFixedTokenList(webPort); err != nil {
		return err
	}
	return validateFixedTokenList(retention)
}

func templateParamString(values map[string]any, key string, fallback string) string {
	value := strings.TrimSpace(anyToString(values[key]))
	if value == "" {
		return fallback
	}
	return value
}

func validateTemplateParamsForCode(executionMode string, templateCode string, templateConfigRaw datatypes.JSON, templateParams map[string]any) error {
	mode := strings.TrimSpace(executionMode)
	code := strings.TrimSpace(templateCode)
	if mode != ExecutionModeFixed || code == "" {
		return nil
	}
	_ = templateConfigRaw
	return validateFixedTemplateParams(code, templateParams)
}
