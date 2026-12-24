package sync

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/bizscope"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"
	"github.com/duanxldragon/pantheon-base/backend/pkg/testmysql"

	"gorm.io/datatypes"
	"gorm.io/gorm"
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	networkingv1 "k8s.io/api/networking/v1"
	"k8s.io/apimachinery/pkg/api/resource"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/kubernetes/fake"
)

type fakeResolver struct {
	client kubernetes.Interface
}

func (f fakeResolver) ClientForCluster(_ context.Context, _, _ uint64) (kubernetes.Interface, error) {
	return f.client, nil
}

func TestDistributedLeaseMutualExclusionAndTakeover(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&SyncLease{}); err != nil {
		t.Fatalf("AutoMigrate SyncLease: %v", err)
	}
	mgr := NewLeaseManager(db, nil)
	clock := time.Now().UTC()
	mgr.now = func() time.Time { return clock }
	key := ClusterLeaseKey(5, 1, 100)

	// Concurrent acquisition across 12 replicas: strictly ONE wins!
	const replicas = 12
	var wins atomic.Int32
	var wg sync.WaitGroup
	for i := 0; i < replicas; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			holder := fmt.Sprintf("replica-%d", idx)
			_, ok, err := mgr.Acquire(context.Background(), key, holder, 30*time.Second)
			if err != nil {
				t.Errorf("replica %d Acquire error: %v", idx, err)
				return
			}
			if ok {
				wins.Add(1)
			}
		}(i)
	}
	wg.Wait()
	if wins.Load() != 1 {
		t.Fatalf("expected exactly 1 replica to win the single-cluster lease, got %d", wins.Load())
	}

	// Sequential exclusion + takeover after expiry.
	key2 := ClusterLeaseKey(5, 2, 101)
	tok1, ok, err := mgr.Acquire(context.Background(), key2, "node-a", 150*time.Millisecond)
	if err != nil || !ok || tok1 != 1 {
		t.Fatalf("node-a acquire failed: tok=%d ok=%v err=%v", tok1, ok, err)
	}
	if _, ok2, err := mgr.Acquire(context.Background(), key2, "node-b", time.Second); err != nil || ok2 {
		t.Fatalf("node-b must be blocked while node-a holds live lease: ok=%v err=%v", ok2, err)
	}
	clock = clock.Add(220 * time.Millisecond)
	tok2, ok3, err := mgr.Acquire(context.Background(), key2, "node-b", time.Second)
	if err != nil || !ok3 || tok2 <= tok1 {
		t.Fatalf("node-b should take over expired lease with higher fencing token: tok1=%d tok2=%d ok=%v err=%v", tok1, tok2, ok3, err)
	}
	if err := mgr.Release(context.Background(), key2, "node-b"); err != nil {
		t.Fatalf("Release: %v", err)
	}
}

func newFakeSkeletonClientset() *fake.Clientset {
	replicas := int32(2)
	return fake.NewSimpleClientset(
		&corev1.Node{
			ObjectMeta: metav1.ObjectMeta{Name: "worker-01", UID: types.UID("uid-node-1"), ResourceVersion: "11"},
			Status: corev1.NodeStatus{
				Addresses:  []corev1.NodeAddress{{Type: corev1.NodeInternalIP, Address: "10.20.0.11"}},
				Capacity:   corev1.ResourceList{corev1.ResourceCPU: resource.MustParse("8"), corev1.ResourceMemory: resource.MustParse("16Gi")},
				Conditions: []corev1.NodeCondition{{Type: corev1.NodeReady, Status: corev1.ConditionTrue}},
			},
		},
		&corev1.Namespace{
			ObjectMeta: metav1.ObjectMeta{Name: "orders", UID: types.UID("uid-ns-1"), ResourceVersion: "12"},
			Status:     corev1.NamespaceStatus{Phase: corev1.NamespaceActive},
		},
		&appsv1.Deployment{
			ObjectMeta: metav1.ObjectMeta{Name: "order-api", Namespace: "orders", UID: types.UID("uid-dep-1"), ResourceVersion: "13", Labels: map[string]string{"app": "order-api"}},
			Spec: appsv1.DeploymentSpec{
				Replicas: &replicas,
				Template: corev1.PodTemplateSpec{Spec: corev1.PodSpec{Containers: []corev1.Container{{Name: "api", Image: "registry.local/order:v1"}}}},
			},
		},
		&corev1.Service{
			ObjectMeta: metav1.ObjectMeta{Name: "order-svc", Namespace: "orders", UID: types.UID("uid-svc-1"), ResourceVersion: "14"},
			Spec:       corev1.ServiceSpec{Type: corev1.ServiceTypeClusterIP, ClusterIP: "10.96.0.10"},
		},
		&networkingv1.Ingress{
			ObjectMeta: metav1.ObjectMeta{Name: "order-ing", Namespace: "orders", UID: types.UID("uid-ing-1"), ResourceVersion: "15"},
			Spec:       networkingv1.IngressSpec{Rules: []networkingv1.IngressRule{{Host: "orders.internal"}}},
		},
		// High-churn Pod & Event MUST NEVER enter biz_sync_resource_state!
		&corev1.Pod{
			ObjectMeta: metav1.ObjectMeta{Name: "order-api-abc123", Namespace: "orders", UID: types.UID("uid-pod-1")},
		},
		&corev1.Event{
			ObjectMeta: metav1.ObjectMeta{Name: "order-evt-1", Namespace: "orders", UID: types.UID("uid-evt-1")},
		},
	)
}

func verifyInitialSkeletonDiscovery(t *testing.T, eng, tenantEng *SyncEngine, src *SyncSource) SyncResourceState {
	t.Helper()
	task, err := tenantEng.TriggerSync(context.Background(), src.ID, TriggerManual, "ops-admin")
	if err != nil {
		t.Fatalf("TriggerSync: %v", err)
	}
	if task.Status != TaskStatusSucceeded || task.DiscoveredCount < 5 {
		t.Fatalf("unexpected sync task result: %+v", task)
	}

	depState := findDiscoveredOrderDeployment(t, tenantEng, src.ID)
	assertDirectHighChurnRejected(t, eng, src)
	return depState
}

func findDiscoveredOrderDeployment(t *testing.T, tenantEng *SyncEngine, sourceID uint64) SyncResourceState {
	t.Helper()
	resources, total, err := tenantEng.ListResources(context.Background(), ResourceQuery{SourceID: sourceID, PageSize: 50})
	if err != nil {
		t.Fatalf("ListResources: %v", err)
	}
	if total < 5 {
		t.Fatalf("expected >=5 skeleton resources, got %d", total)
	}
	var depState SyncResourceState
	for _, r := range resources {
		if IsBlockedHighChurnKind(r.ResourceKind) {
			t.Fatalf("CRITICAL: high-churn kind %q persisted in biz_sync_resource_state!", r.ResourceKind)
		}
		if r.ResourceKind == KindDeployment && r.ResourceName == "order-api" {
			depState = r
		}
	}
	if depState.ID == 0 {
		t.Fatal("Deployment order-api not discovered")
	}
	return depState
}

func assertDirectHighChurnRejected(t *testing.T, eng *SyncEngine, src *SyncSource) {
	t.Helper()
	stats, err := eng.PersistDiscoveredResources(context.Background(), src, 501, []DiscoveredResource{
		{Kind: "Pod", Namespace: "orders", Name: "ephemeral-pod"},
		{Kind: "Event", Namespace: "orders", Name: "ephemeral-event"},
	}, time.Now().UTC())
	if err != nil {
		t.Fatalf("PersistDiscoveredResources: %v", err)
	}
	if stats.rejectedHighChurn != 2 {
		t.Fatalf("expected 2 high-churn resources rejected, got %d", stats.rejectedHighChurn)
	}
}

func assertLineageContainsRequiredKinds(t *testing.T, tenantEng *SyncEngine, bizScopeID uint64) {
	t.Helper()
	lineage, err := tenantEng.QueryLineage(context.Background(), LineageQuery{BusinessScopeID: bizScopeID})
	if err != nil {
		t.Fatalf("QueryLineage: %v", err)
	}
	kinds := make(map[string]bool, len(lineage.Nodes))
	for _, n := range lineage.Nodes {
		kinds[n.Kind] = true
	}
	for _, required := range []string{"BizScope", "App", KindDeployment, KindNode, "CMDB_VM"} {
		if !kinds[required] {
			t.Fatalf("lineage graph missing kind %q: nodes=%+v edges=%+v", required, lineage.Nodes, lineage.Edges)
		}
	}
}

func verifyPlatformOwnershipSurvivesResync(t *testing.T, db *gorm.DB, fakeK8s *fake.Clientset, tenantEng *SyncEngine, srcID, depStateID, bizScopeID uint64) {
	t.Helper()
	if _, err := tenantEng.UpdatePlatformOwnership(context.Background(), depStateID, UpdatePlatformOwnershipRequest{
		BusinessScopeID: bizScopeID,
		AppName:         "order-service",
		Owner:           "alice",
		Labels:          map[string]string{"tier": "core-payment"},
	}); err != nil {
		t.Fatalf("UpdatePlatformOwnership: %v", err)
	}

	depObj, _ := fakeK8s.AppsV1().Deployments("orders").Get(context.Background(), "order-api", metav1.GetOptions{})
	depObj.Spec.Template.Spec.Containers[0].Image = "registry.local/order:v2"
	depObj.ResourceVersion = "19"
	_, _ = fakeK8s.AppsV1().Deployments("orders").Update(context.Background(), depObj, metav1.UpdateOptions{})

	if _, err := tenantEng.TriggerSync(context.Background(), srcID, TriggerManual, "ops-admin"); err != nil {
		t.Fatalf("second TriggerSync: %v", err)
	}

	var after SyncResourceState
	if err := db.First(&after, depStateID).Error; err != nil {
		t.Fatalf("reload depState: %v", err)
	}
	if after.BusinessScopeID != bizScopeID || after.AppName != "order-service" || after.Owner != "alice" || !strings.Contains(string(after.LabelsJSON), "core-payment") {
		t.Fatalf("platform-authoritative fields were overwritten! after=%+v", after)
	}
	if after.LifecycleState != LifecycleDrifted {
		t.Fatalf("expected Managed Deployment with external image change to become Drifted, got %q", after.LifecycleState)
	}
}

func verifyIngressDeletionTransition(t *testing.T, fakeK8s *fake.Clientset, tenantEng *SyncEngine, srcID uint64) {
	t.Helper()
	if err := fakeK8s.NetworkingV1().Ingresses("orders").Delete(context.Background(), "order-ing", metav1.DeleteOptions{}); err != nil {
		t.Fatalf("delete ingress: %v", err)
	}
	delTask, err := tenantEng.TriggerSync(context.Background(), srcID, TriggerManual, "ops-admin")
	if err != nil || delTask.DeletedCount != 1 {
		t.Fatalf("expected 1 deleted resource after Ingress removal, got task=%+v err=%v", delTask, err)
	}
	deletedIng, _, err := tenantEng.ListResources(context.Background(), ResourceQuery{SourceID: srcID, ResourceKind: KindIngress, LifecycleState: LifecycleDeleted})
	if err != nil || len(deletedIng) != 1 {
		t.Fatalf("expected Ingress lifecycle state Deleted, got %d err=%v", len(deletedIng), err)
	}
}

func TestK8sSkeletonDiscoveryExcludesPodsAndEventsAndPreservesPlatformOwnershipAndLineage(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&bizscope.BizScope{}, &host.Host{}); err != nil {
		t.Fatalf("AutoMigrate cmdb/bizscope: %v", err)
	}
	eng := NewSyncEngine(db, nil, nil)
	eng.SetHostDiscoveryCapability(cmdb.NewDeployCMDBCapability(db))
	if err := eng.Migrate(); err != nil {
		t.Fatalf("Migrate sync tables: %v", err)
	}

	fakeK8s := newFakeSkeletonClientset()
	eng.RegisterAdapter(NewK8sDiscoveryAdapter(nil, fakeResolver{client: fakeK8s}))

	tenantEng := eng.WithTenantContext(&tenant.Context{TenantID: 21, Mode: tenant.ModeMulti})
	src, err := tenantEng.CreateSource(context.Background(), UpsertSyncSourceRequest{
		Name:        "prod-cluster-a",
		SourceType:  SourceTypeK8sCluster,
		TargetRefID: 501,
		Endpoint:    "https://k8s-a.internal:6443",
	}, "ops-admin")
	if err != nil {
		t.Fatalf("CreateSource: %v", err)
	}

	depState := verifyInitialSkeletonDiscovery(t, eng, tenantEng, src)

	bs := bizscope.BizScope{TenantID: 21, Code: "checkout", Name: "Checkout Domain", Environment: "prod", Status: "active"}
	if err := db.Create(&bs).Error; err != nil {
		t.Fatalf("create bizscope: %v", err)
	}
	vm := host.Host{TenantID: 21, Hostname: "worker-01", IP: "10.20.0.11", OS: "linux", ConnectivityState: host.HostConnectivityReachable, LifecycleState: host.HostLifecycleAssigned}
	if err := db.Create(&vm).Error; err != nil {
		t.Fatalf("create cmdb host: %v", err)
	}

	verifyPlatformOwnershipSurvivesResync(t, db, fakeK8s, tenantEng, src.ID, depState.ID, bs.ID)
	assertLineageContainsRequiredKinds(t, tenantEng, bs.ID)
	verifyIngressDeletionTransition(t, fakeK8s, tenantEng, src.ID)
}

func startFakeSSHBannerServer(t *testing.T) net.Listener {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen ssh: %v", err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go acceptSSHBannerLoop(ln)
	return ln
}

func acceptSSHBannerLoop(ln net.Listener) {
	for {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		_, _ = conn.Write([]byte("SSH-2.0-OpenSSH_9.6\r\n"))
		_ = conn.Close()
	}
}

func startFakeMySQLGreetingServer(t *testing.T) net.Listener {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen mysql: %v", err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go acceptMySQLGreetingLoop(ln)
	return ln
}

func acceptMySQLGreetingLoop(ln net.Listener) {
	for {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		payload := append([]byte{10}, []byte("8.0.39-pantheon\x00")...)
		hdr := []byte{byte(len(payload)), byte(len(payload) >> 8), byte(len(payload) >> 16), 0}
		_, _ = conn.Write(append(hdr, payload...))
		_ = conn.Close()
	}
}

func startFakeRedisInfoServer(t *testing.T) (net.Listener, *atomic.Bool) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen redis: %v", err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	forbidden := &atomic.Bool{}
	go acceptFakeRedisLoop(ln, forbidden)
	return ln, forbidden
}

func acceptFakeRedisLoop(ln net.Listener, forbidden *atomic.Bool) {
	for {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		go serveFakeRedisConn(conn, forbidden)
	}
}

func serveFakeRedisConn(c net.Conn, forbidden *atomic.Bool) {
	defer func() { _ = c.Close() }()
	r := bufio.NewReader(c)
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			return
		}
		args := readRESPCommandArgs(r, line)
		if len(args) == 0 {
			continue
		}
		handleFakeRedisCommand(c, strings.ToUpper(args[0]), forbidden)
	}
}

func readRESPCommandArgs(r *bufio.Reader, header string) []string {
	if !strings.HasPrefix(header, "*") {
		return nil
	}
	var argc int
	_, _ = fmt.Sscanf(header, "*%d", &argc)
	args := make([]string, 0, argc)
	for i := 0; i < argc; i++ {
		_, _ = r.ReadString('\n')
		argLine, _ := r.ReadString('\n')
		args = append(args, strings.TrimSpace(argLine))
	}
	return args
}

func handleFakeRedisCommand(c net.Conn, cmd string, forbidden *atomic.Bool) {
	switch cmd {
	case "PING":
		_, _ = c.Write([]byte("+PONG\r\n"))
	case "INFO":
		body := "redis_version:7.2.4\r\nredis_mode:standalone\r\nrole:master\r\nconnected_slaves:2\r\n"
		_, _ = fmt.Fprintf(c, "$%d\r\n%s\r\n", len(body), body)
	default:
		forbidden.Store(true)
		_, _ = c.Write([]byte("-ERR forbidden\r\n"))
	}
}

func verifyMySQLMetadataDiscovery(t *testing.T, tEng *SyncEngine) {
	t.Helper()
	mysqlSrc, err := tEng.CreateSource(context.Background(), UpsertSyncSourceRequest{
		Name:       "billing-mysql",
		SourceType: SourceTypeMySQL,
		Config: map[string]any{
			"allowPrivateIps": true,
			"targets": []map[string]any{
				{"name": "mysql-primary", "host": "10.50.2.10", "port": 3306, "allowPrivateIps": true},
			},
		},
	}, "ops")
	if err != nil {
		t.Fatalf("CreateSource mysql: %v", err)
	}
	if _, err := tEng.TriggerSync(context.Background(), mysqlSrc.ID, TriggerManual, "ops"); err != nil {
		t.Fatalf("MySQL TriggerSync: %v", err)
	}
	mysqlRes, _, err := tEng.ListResources(context.Background(), ResourceQuery{ResourceKind: KindMySQLInstance})
	if err != nil || len(mysqlRes) != 1 {
		t.Fatalf("expected 1 MySQLInstance, got %d err=%v", len(mysqlRes), err)
	}
	var mysqlSpec map[string]any
	_ = json.Unmarshal(mysqlRes[0].ExternalSpecJSON, &mysqlSpec)
	if mysqlSpec["version"] != "8.0.39-pantheon" {
		t.Fatalf("unexpected MySQL version metadata: %+v", mysqlSpec)
	}
}

func verifyRedisMetadataAndOwnership(t *testing.T, db *gorm.DB, tEng *SyncEngine, redisReadForbidden *atomic.Bool) {
	t.Helper()
	redisSrc, err := tEng.CreateSource(context.Background(), UpsertSyncSourceRequest{
		Name:       "session-redis",
		SourceType: SourceTypeRedis,
		Config: map[string]any{
			"allowPrivateIps": true,
			"targets": []map[string]any{
				{"name": "redis-master", "host": "10.50.3.10", "port": 6379, "allowPrivateIps": true},
			},
		},
	}, "ops")
	if err != nil {
		t.Fatalf("CreateSource redis: %v", err)
	}
	if _, err := tEng.TriggerSync(context.Background(), redisSrc.ID, TriggerManual, "ops"); err != nil {
		t.Fatalf("Redis TriggerSync: %v", err)
	}
	if redisReadForbidden.Load() {
		t.Fatal("CRITICAL: Redis discovery issued a forbidden business-data command")
	}

	redisRes, _, err := tEng.ListResources(context.Background(), ResourceQuery{ResourceKind: KindRedisInstance})
	if err != nil || len(redisRes) != 1 {
		t.Fatalf("expected 1 RedisInstance, got %d err=%v", len(redisRes), err)
	}
	if _, err := tEng.UpdatePlatformOwnership(context.Background(), redisRes[0].ID, UpdatePlatformOwnershipRequest{
		BusinessScopeID: 999,
		AppName:         "session-cache",
		Owner:           "dba-owner",
	}); err != nil {
		t.Fatalf("UpdatePlatformOwnership redis: %v", err)
	}
	if _, err := tEng.TriggerSync(context.Background(), redisSrc.ID, TriggerManual, "ops"); err != nil {
		t.Fatalf("second Redis TriggerSync: %v", err)
	}
	var redisReload SyncResourceState
	if err := db.First(&redisReload, redisRes[0].ID).Error; err != nil {
		t.Fatalf("reload redis state: %v", err)
	}
	if redisReload.BusinessScopeID != 999 || redisReload.Owner != "dba-owner" || redisReload.AppName != "session-cache" {
		t.Fatalf("Redis re-sync overwrote platform-authoritative fields: %+v", redisReload)
	}
}

func verifyVMProbePreservesHostOwnership(t *testing.T, db *gorm.DB, tEng *SyncEngine, hostID uint64) {
	t.Helper()
	vmSrc, err := tEng.CreateSource(context.Background(), UpsertSyncSourceRequest{
		Name:       "cmdb-vm-probe",
		SourceType: SourceTypeVMHost,
	}, "ops")
	if err != nil {
		t.Fatalf("CreateSource vm: %v", err)
	}
	vmTask, err := tEng.TriggerSync(context.Background(), vmSrc.ID, TriggerManual, "ops")
	if err != nil || vmTask.Status != TaskStatusSucceeded {
		t.Fatalf("VM TriggerSync failed: task=%+v err=%v", vmTask, err)
	}

	var reloadedHost host.Host
	if err := db.First(&reloadedHost, hostID).Error; err != nil {
		t.Fatalf("reload host: %v", err)
	}
	if reloadedHost.ConnectivityState != host.HostConnectivityReachable {
		t.Fatalf("expected connectivity_state=reachable, got %q", reloadedHost.ConnectivityState)
	}
	if reloadedHost.BusinessScopeID != 888 || reloadedHost.Owner != "sre-lead" || reloadedHost.DeptID != 77 || reloadedHost.Remark != "handcrafted-remark" || reloadedHost.LifecycleState != host.HostLifecycleAssigned {
		t.Fatalf("VM probe overwrote platform-authoritative CMDB host fields: %+v", reloadedHost)
	}
}

func verifySyncEngineHealthAndLifecycle(t *testing.T, eng, tEng *SyncEngine) {
	t.Helper()
	health, err := tEng.GetHealthOverview(context.Background())
	if err != nil || health.TotalSources < 3 || health.HealthySources < 3 {
		t.Fatalf("unexpected HealthOverview: %+v err=%v", health, err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	eng.Start(ctx)
	stopCtx, stopCancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer stopCancel()
	if err := eng.Stop(stopCtx); err != nil {
		t.Fatalf("SyncEngine.Stop: %v", err)
	}
}

func TestStage5VMAndMiddlewareAdaptersPreservePlatformAuthoritativeFields(t *testing.T) {
	db := testmysql.Open(t)
	if err := db.AutoMigrate(&host.Host{}); err != nil {
		t.Fatalf("AutoMigrate host: %v", err)
	}
	eng := NewSyncEngine(db, nil, nil)
	eng.SetHostDiscoveryCapability(cmdb.NewDeployCMDBCapability(db))
	if err := eng.Migrate(); err != nil {
		t.Fatalf("Migrate sync: %v", err)
	}

	// 1. Verify SSRF protection blocks loopback & cloud metadata 169.254.169.254 even when allowPrivateIPs=true.
	if err := ValidateInfraProbeTarget("169.254.169.254", 22, []int{22}, true); !errors.Is(err, ErrProbeTargetBlocked) {
		t.Fatalf("cloud metadata IP must be blocked, got %v", err)
	}
	if err := ValidateInfraProbeTarget("127.0.0.1", 3306, []int{3306}, true); !errors.Is(err, ErrProbeTargetBlocked) {
		t.Fatalf("loopback IP must be blocked, got %v", err)
	}

	// 2. Start local fake SSH, MySQL greeting, and Redis INFO servers routed through test dialer.
	sshLn := startFakeSSHBannerServer(t)
	mysqlLn := startFakeMySQLGreetingServer(t)
	redisLn, redisReadForbidden := startFakeRedisInfoServer(t)

	// Seed a CMDB host with platform-authoritative attributes.
	origLabels := datatypes.JSON([]byte(`{"env":"prod","tier":"db"}`))
	seedHost := host.Host{
		TenantID:          30,
		Hostname:          "vm-app-01",
		IP:                "10.50.1.10",
		SSHPort:           22,
		OS:                "linux",
		BusinessScopeID:   888,
		BusinessScopeCode: "billing",
		BusinessScopeName: "Billing Core",
		DeptID:            77,
		Owner:             "sre-lead",
		Remark:            "handcrafted-remark",
		LabelValues:       origLabels,
		LifecycleState:    host.HostLifecycleAssigned,
		ConnectivityState: host.HostConnectivityUnknown,
	}
	if err := db.Create(&seedHost).Error; err != nil {
		t.Fatalf("seed host: %v", err)
	}

	eng.RegisterAdapter(NewVMProbeAdapter(cmdb.NewDeployCMDBCapability(db), VMProbeConfig{
		Timeout:         2 * time.Second,
		AllowedPorts:    []int{22},
		AllowPrivateIPs: true,
		ReadSSHBanner:   true,
	}, func(ctx context.Context, network, _ string) (net.Conn, error) {
		var d net.Dialer
		return d.DialContext(ctx, network, sshLn.Addr().String())
	}))
	eng.RegisterAdapter(NewMySQLDiscoveryAdapter(func(ctx context.Context, network, _ string) (net.Conn, error) {
		var d net.Dialer
		return d.DialContext(ctx, network, mysqlLn.Addr().String())
	}, 2*time.Second))
	eng.RegisterAdapter(NewRedisDiscoveryAdapter(func(ctx context.Context, network, _ string) (net.Conn, error) {
		var d net.Dialer
		return d.DialContext(ctx, network, redisLn.Addr().String())
	}, 2*time.Second))

	tEng := eng.WithTenantContext(&tenant.Context{TenantID: 30, Mode: tenant.ModeMulti})

	verifyVMProbePreservesHostOwnership(t, db, tEng, seedHost.ID)
	verifyMySQLMetadataDiscovery(t, tEng)
	verifyRedisMetadataAndOwnership(t, db, tEng, redisReadForbidden)
	verifySyncEngineHealthAndLifecycle(t, eng, tEng)
}

func TestMigration000052UpAndDownExecuteCleanly(t *testing.T) {
	db := testmysql.Open(t)
	for _, name := range []string{"000052_unified_sync_center.up.sql", "000052_unified_sync_center.down.sql", "000052_unified_sync_center.up.sql"} {
		raw, err := os.ReadFile(filepath.Join("..", "migrations", name))
		if err != nil {
			t.Fatalf("read migration %s: %v", name, err)
		}
		for _, stmt := range strings.Split(string(raw), ";") {
			trimmed := strings.TrimSpace(stmt)
			if trimmed == "" || strings.HasPrefix(trimmed, "--") {
				continue
			}
			if err := db.Exec(trimmed).Error; err != nil {
				t.Fatalf("migration %s failed on statement %q: %v", name, trimmed, err)
			}
		}
	}
}
