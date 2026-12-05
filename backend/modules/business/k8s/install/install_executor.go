package install

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/k8s/cluster"
	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"gopkg.in/yaml.v3"
	"gorm.io/gorm"
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	apierrors "k8s.io/apimachinery/pkg/api/errors"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/client-go/kubernetes"
)

func initialSteps() []InstallStep {
	return []InstallStep{
		{Name: "preflight", Status: statusPending},
		{Name: "namespace", Status: statusPending},
		{Name: "config", Status: statusPending},
		{Name: "deploy", Status: statusPending},
		{Name: "verify", Status: statusPending},
	}
}

func encodeSteps(steps []InstallStep) string {
	b, _ := json.Marshal(steps)
	return string(b)
}

func decodeSteps(raw string) []InstallStep {
	if strings.TrimSpace(raw) == "" {
		return initialSteps()
	}
	var steps []InstallStep
	if err := json.Unmarshal([]byte(raw), &steps); err != nil {
		return initialSteps()
	}
	return steps
}

func (s *InstallService) tenantDB(tenantCtx *tenant.Context) *gorm.DB {
	if s.db == nil {
		return nil
	}
	if tenantCtx == nil {
		return s.db
	}
	return s.db.Scopes(tenant.WithTenantScope(tenantCtx))
}

func (s *InstallService) findByID(id uint64, tenantCtx *tenant.Context) (*Install, error) {
	if s.db == nil {
		return nil, errors.New("database.not_initialized")
	}
	var rec Install
	if err := s.tenantDB(tenantCtx).First(&rec, id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, common.NewNotFound(msgNotFound)
		}
		return nil, err
	}
	return &rec, nil
}

func installErrorCode(err error) int {
	if errors.Is(err, common.ErrConflict) {
		return 409
	}
	return common.CodeForError(err)
}

// Wait blocks until all launched asynchronous install executions finish.
func (s *InstallService) Wait() {
	s.wg.Wait()
}

func (s *InstallService) cancelExecution(id uint64) {
	s.mu.Lock()
	cancel, ok := s.cancels[id]
	if ok {
		delete(s.cancels, id)
	}
	s.mu.Unlock()
	if ok && cancel != nil {
		cancel()
	}
}

func (s *InstallService) launchAsync(id uint64, tenantCtx *tenant.Context, dataScope *common.DataScopeReq) {
	ctx, cancel := context.WithTimeout(context.Background(), installOpTimeout)
	s.mu.Lock()
	if prev, ok := s.cancels[id]; ok {
		prev()
	}
	s.cancels[id] = cancel
	s.mu.Unlock()

	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		defer func() {
			s.mu.Lock()
			delete(s.cancels, id)
			s.mu.Unlock()
			cancel()
		}()
		s.executeInstall(ctx, id, tenantCtx, dataScope)
	}()
}

func (s *InstallService) resolveClientset(ctx context.Context, tenantCtx *tenant.Context, clusterID uint64, dataScope *common.DataScopeReq) (kubernetes.Interface, error) {
	if s.clientsetFactory != nil {
		return s.clientsetFactory(ctx, tenantCtx, clusterID, dataScope)
	}
	if clusterID == 0 {
		return nil, nil
	}
	cSvc := s.clusterSvc
	if cSvc == nil && s.db != nil {
		cSvc = cluster.NewClusterService(s.db)
	}
	if cSvc == nil {
		return nil, errors.New("k8s.cluster.provider_required")
	}
	return cSvc.WithTenantContext(tenantCtx).GetClientsetWithContext(ctx, clusterID, dataScope)
}

func (s *InstallService) executeInstall(ctx context.Context, id uint64, tenantCtx *tenant.Context, dataScope *common.DataScopeReq) {
	rec, err := s.findByID(id, tenantCtx)
	if err != nil {
		return
	}
	steps := initialSteps()
	var logBuf strings.Builder
	now := time.Now().UTC()
	rec.Status = statusRunning
	rec.StartedAt = &now
	rec.Progress = 5
	appendLog(&logBuf, fmt.Sprintf("starting %s install for cluster=%s host=%s namespace=%s", rec.InstallType, rec.ClusterCode, rec.HostIP, rec.Namespace))
	s.persistState(tenantCtx, rec, steps, &logBuf)

	failAt := func(stepIdx int, stepErr error) {
		finish := time.Now().UTC()
		if errors.Is(ctx.Err(), context.Canceled) {
			steps[stepIdx].Status = statusCancelled
			steps[stepIdx].Message = "cancelled"
			rec.Status = statusCancelled
			rec.Message = "cancelled by operator"
		} else {
			steps[stepIdx].Status = statusFailed
			steps[stepIdx].Message = stepErr.Error()
			rec.Status = statusFailed
			rec.Message = stepErr.Error()
		}
		steps[stepIdx].FinishedAt = finish.Format(time.RFC3339)
		rec.FinishedAt = &finish
		appendLog(&logBuf, fmt.Sprintf("step %s failed: %v", steps[stepIdx].Name, stepErr))
		s.persistState(tenantCtx, rec, steps, &logBuf)
	}

	// Step 0: preflight
	steps[0].Status = statusRunning
	steps[0].StartedAt = time.Now().UTC().Format(time.RFC3339)
	clientset, err := s.resolveClientset(ctx, tenantCtx, rec.ClusterID, dataScope)
	if err != nil {
		failAt(0, err)
		return
	}
	if clientset == nil {
		failAt(0, errors.New("k8s.install.cluster_client_required"))
		return
	}
	if _, verErr := clientset.Discovery().ServerVersion(); verErr != nil {
		// Fake clientsets return a version without error; real unreachable clusters fail here.
		failAt(0, verErr)
		return
	}
	steps[0].Status = statusSucceeded
	steps[0].Message = "cluster API reachable"
	steps[0].FinishedAt = time.Now().UTC().Format(time.RFC3339)
	rec.Progress = 20
	appendLog(&logBuf, "preflight check succeeded: Kubernetes API server is reachable")
	s.persistState(tenantCtx, rec, steps, &logBuf)

	if ctx.Err() != nil {
		failAt(1, ctx.Err())
		return
	}

	// Step 1: namespace ensure
	steps[1].Status = statusRunning
	steps[1].StartedAt = time.Now().UTC().Format(time.RFC3339)
	ns := strings.TrimSpace(rec.Namespace)
	if ns == "" {
		ns = "kube-system"
	}
	if _, nsErr := clientset.CoreV1().Namespaces().Get(ctx, ns, metav1.GetOptions{}); apierrors.IsNotFound(nsErr) {
		if _, createErr := clientset.CoreV1().Namespaces().Create(ctx, &corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{Name: ns},
		}, metav1.CreateOptions{}); createErr != nil && !apierrors.IsAlreadyExists(createErr) {
			failAt(1, createErr)
			return
		}
		appendLog(&logBuf, fmt.Sprintf("created namespace %s", ns))
	} else if nsErr != nil {
		failAt(1, nsErr)
		return
	} else {
		appendLog(&logBuf, fmt.Sprintf("verified existing namespace %s", ns))
	}
	steps[1].Status = statusSucceeded
	steps[1].Message = "namespace ready: " + ns
	steps[1].FinishedAt = time.Now().UTC().Format(time.RFC3339)
	rec.Progress = 45
	s.persistState(tenantCtx, rec, steps, &logBuf)

	if ctx.Err() != nil {
		failAt(2, ctx.Err())
		return
	}

	// Step 2: bootstrap configmap
	steps[2].Status = statusRunning
	steps[2].StartedAt = time.Now().UTC().Format(time.RFC3339)
	cmName := bootstrapConfigMapName(rec.ClusterCode, rec.Component)
	cm := &corev1.ConfigMap{
		ObjectMeta: metav1.ObjectMeta{
			Name:      cmName,
			Namespace: ns,
			Labels: map[string]string{
				"app.kubernetes.io/managed-by": "pantheon-ops",
				"pantheon.io/install-type":     rec.InstallType,
			},
		},
		Data: map[string]string{
			"clusterCode": rec.ClusterCode,
			"hostIP":      rec.HostIP,
			"installType": rec.InstallType,
			"component":   rec.Component,
			"version":     rec.Version,
		},
	}
	if _, cmErr := clientset.CoreV1().ConfigMaps(ns).Create(ctx, cm, metav1.CreateOptions{}); apierrors.IsAlreadyExists(cmErr) {
		if _, updErr := clientset.CoreV1().ConfigMaps(ns).Update(ctx, cm, metav1.UpdateOptions{}); updErr != nil {
			failAt(2, updErr)
			return
		}
	} else if cmErr != nil {
		failAt(2, cmErr)
		return
	}
	steps[2].Status = statusSucceeded
	steps[2].Message = "bootstrap ConfigMap applied: " + cmName
	steps[2].FinishedAt = time.Now().UTC().Format(time.RFC3339)
	rec.Progress = 65
	appendLog(&logBuf, fmt.Sprintf("applied bootstrap ConfigMap %s/%s", ns, cmName))
	s.persistState(tenantCtx, rec, steps, &logBuf)

	if ctx.Err() != nil {
		failAt(3, ctx.Err())
		return
	}

	// Step 3: deploy manifests (if supplied)
	steps[3].Status = statusRunning
	steps[3].StartedAt = time.Now().UTC().Format(time.RFC3339)
	appliedCount := 0
	if strings.TrimSpace(rec.ManifestYAML) != "" {
		applied, applyErr := applyInstallManifests(ctx, clientset, ns, rec.ManifestYAML)
		if applyErr != nil {
			failAt(3, applyErr)
			return
		}
		appliedCount = applied
		appendLog(&logBuf, fmt.Sprintf("applied %d manifest object(s) in namespace %s", appliedCount, ns))
	} else {
		appendLog(&logBuf, "no additional component manifest provided; bootstrap config complete")
	}
	steps[3].Status = statusSucceeded
	steps[3].Message = fmt.Sprintf("applied %d object(s)", appliedCount)
	steps[3].FinishedAt = time.Now().UTC().Format(time.RFC3339)
	rec.Progress = 85
	s.persistState(tenantCtx, rec, steps, &logBuf)

	// Step 4: verify
	steps[4].Status = statusRunning
	steps[4].StartedAt = time.Now().UTC().Format(time.RFC3339)
	if _, getErr := clientset.CoreV1().ConfigMaps(ns).Get(ctx, cmName, metav1.GetOptions{}); getErr != nil {
		failAt(4, getErr)
		return
	}
	doneAt := time.Now().UTC()
	steps[4].Status = statusSucceeded
	steps[4].Message = "verified installation artifacts"
	steps[4].FinishedAt = doneAt.Format(time.RFC3339)
	rec.Status = statusSucceeded
	rec.Progress = 100
	rec.Message = "install completed"
	rec.FinishedAt = &doneAt
	appendLog(&logBuf, "verification passed: installation completed")
	s.persistState(tenantCtx, rec, steps, &logBuf)
}

func (s *InstallService) persistState(tenantCtx *tenant.Context, rec *Install, steps []InstallStep, logBuf *strings.Builder) {
	rec.StepsJSON = encodeSteps(steps)
	rec.Logs = logBuf.String()
	_ = s.tenantDB(tenantCtx).Save(rec).Error
}

func appendLog(buf *strings.Builder, line string) {
	buf.WriteString(time.Now().UTC().Format(time.RFC3339))
	buf.WriteString(" ")
	buf.WriteString(line)
	buf.WriteString("\n")
}

func bootstrapConfigMapName(clusterCode, component string) string {
	base := strings.ToLower(strings.TrimSpace(clusterCode))
	if c := strings.ToLower(strings.TrimSpace(component)); c != "" {
		base += "-" + c
	}
	replacer := strings.NewReplacer("_", "-", ".", "-", " ", "-", "/", "-")
	cleaned := strings.Trim(replacer.Replace(base), "-")
	if cleaned == "" {
		cleaned = "default"
	}
	name := "pantheon-install-" + cleaned
	if len(name) > 63 {
		name = strings.TrimRight(name[:63], "-")
	}
	return name
}

func applyInstallManifests(ctx context.Context, clientset kubernetes.Interface, defaultNS, manifest string) (int, error) {
	dec := yaml.NewDecoder(strings.NewReader(manifest))
	applied := 0
	for {
		var doc map[string]any
		err := dec.Decode(&doc)
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return applied, err
		}
		if len(doc) == 0 {
			continue
		}
		if err := applyInstallObject(ctx, clientset, defaultNS, doc); err != nil {
			return applied, err
		}
		applied++
	}
	return applied, nil
}

func applyInstallObject(ctx context.Context, clientset kubernetes.Interface, defaultNS string, doc map[string]any) error {
	rawJSON, err := json.Marshal(doc)
	if err != nil {
		return err
	}
	kind, _ := doc["kind"].(string)
	switch kind {
	case "ConfigMap":
		var obj corev1.ConfigMap
		if err := json.Unmarshal(rawJSON, &obj); err != nil {
			return err
		}
		if obj.Namespace == "" {
			obj.Namespace = defaultNS
		}
		_, err := clientset.CoreV1().ConfigMaps(obj.Namespace).Create(ctx, &obj, metav1.CreateOptions{})
		if apierrors.IsAlreadyExists(err) {
			_, err = clientset.CoreV1().ConfigMaps(obj.Namespace).Update(ctx, &obj, metav1.UpdateOptions{})
		}
		return err
	case "Service":
		var obj corev1.Service
		if err := json.Unmarshal(rawJSON, &obj); err != nil {
			return err
		}
		if obj.Namespace == "" {
			obj.Namespace = defaultNS
		}
		_, err := clientset.CoreV1().Services(obj.Namespace).Create(ctx, &obj, metav1.CreateOptions{})
		if apierrors.IsAlreadyExists(err) {
			existing, getErr := clientset.CoreV1().Services(obj.Namespace).Get(ctx, obj.Name, metav1.GetOptions{})
			if getErr != nil {
				return getErr
			}
			obj.ResourceVersion = existing.ResourceVersion
			obj.Spec.ClusterIP = existing.Spec.ClusterIP
			_, err = clientset.CoreV1().Services(obj.Namespace).Update(ctx, &obj, metav1.UpdateOptions{})
		}
		return err
	case "Deployment":
		var obj appsv1.Deployment
		if err := json.Unmarshal(rawJSON, &obj); err != nil {
			return err
		}
		if obj.Namespace == "" {
			obj.Namespace = defaultNS
		}
		_, err := clientset.AppsV1().Deployments(obj.Namespace).Create(ctx, &obj, metav1.CreateOptions{})
		if apierrors.IsAlreadyExists(err) {
			_, err = clientset.AppsV1().Deployments(obj.Namespace).Update(ctx, &obj, metav1.UpdateOptions{})
		}
		return err
	default:
		return fmt.Errorf("unsupported install manifest kind: %s", kind)
	}
}
