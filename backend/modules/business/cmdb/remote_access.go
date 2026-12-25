package cmdb

import (
	"context"
	"errors"
	"time"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/agent"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/batch"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/filemanager"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/history"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/recording"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/schedule"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/webshell"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"
	"github.com/duanxldragon/pantheon-base/backend/pkg/tenant"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

// BackgroundRegistrar lets the composition root own remote-access background
// task lifecycle (start, reverse-order stop, timeout and diagnostics).
type BackgroundRegistrar interface {
	AddStarter(name, moduleID string, start func(context.Context) error, stop func())
	AddRunner(name, moduleID string, run func(context.Context), stop func())
}

// InitCmdbRemoteAccess wires the shared remote-access providers, CMDB WebShell
// and host file manager routes under the authenticated/DataScoped CMDB group.
// It must run after the host service credential resolver is configured.
func InitCmdbRemoteAccess(
	r *gin.RouterGroup,
	db *gorm.DB,
	hostService *host.HostService,
	credentials remoteaccess.CredentialResolver,
	recorder *remote.Recorder,
	limits remoteaccess.Limits,
	registrars ...BackgroundRegistrar,
) error {
	if r == nil || db == nil || hostService == nil || credentials == nil || recorder == nil {
		return errors.New("business.cmdb.remote.initInvalid")
	}
	if err := recorder.Migrate(); err != nil {
		return err
	}
	if err := RegisterRemoteRequestLimits(limits); err != nil {
		return err
	}
	if err := RegisterRemoteAuditRoutes(); err != nil {
		return err
	}
	shellProvider := remoteaccess.NewShellProvider(credentials, recorder, limits)
	fileProvider := remoteaccess.NewFileProvider(credentials, recorder, limits)
	commandProvider := remoteaccess.NewCommandProvider(credentials, recorder, limits)
	webshellService := webshell.NewService(hostService, shellProvider, recorder, limits)
	fileService := filemanager.NewService(hostService, fileProvider, recorder, limits)
	commandService := command.NewService(db, hostService, commandProvider, limits)
	inspectionService := inspection.NewService(db, hostService, commandProvider, limits)
	if err := commandService.Migrate(); err != nil {
		return err
	}
	if err := inspectionService.Migrate(); err != nil {
		return err
	}
	historyService := history.NewService(db, hostService)
	batchService := batch.NewService(commandService, inspectionService)
	scriptService := script.NewService(db, commandService, inspectionService)
	if err := scriptService.Migrate(); err != nil {
		return err
	}
	scheduleService := schedule.NewService(db, scriptService, hostService)
	if err := scheduleService.Migrate(); err != nil {
		return err
	}
	agentService := agent.NewService(db)
	if err := agentService.Migrate(); err != nil {
		return err
	}
	recordingService := recording.NewService(db)
	if err := recordingService.Migrate(); err != nil {
		return err
	}
	webshellService.SetRecording(recordingService, webshell.RecordingPolicy{})

	cmdb, err := contracts.TenantScopedBusinessGroup(r, cmdbRoutePath, contracts.BusinessTenantGroupOptions{
		DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true,
	})
	if err != nil {
		return err
	}
	webshellHandler := webshell.NewHandler(webshellService)
	webshellHandler.SetRecordingPolicyResolver(func(c *gin.Context) webshell.RecordingPolicy {
		if c == nil {
			return webshell.RecordingPolicy{}
		}
		tenantCtx := tenant.FromGin(c)
		if tenantCtx == nil {
			return webshell.RecordingPolicy{}
		}
		policy := recordingService.Policy(c.Request.Context(), tenantCtx.TenantID)
		return webshell.RecordingPolicy{Enabled: policy.Enabled, RetentionDays: policy.RetentionDays}
	})
	webshellHandler.RegisterRoutes(cmdb)
	recordingHandler := recording.NewHandler(recordingService)
	recordingHandler.SetHostResolver(hostService)
	recordingHandler.RegisterRoutes(cmdb)
	filemanager.NewHandler(fileService).RegisterRoutes(cmdb)
	command.NewHandler(commandService).RegisterRoutes(cmdb)
	inspection.NewHandler(inspectionService).RegisterRoutes(cmdb)
	history.NewHandler(historyService).RegisterRoutes(cmdb)
	batch.NewHandler(batchService).RegisterRoutes(cmdb)
	script.NewHandler(scriptService).RegisterRoutes(cmdb)
	schedule.NewHandler(scheduleService).RegisterRoutes(cmdb)
	agentHandler := agent.NewHandler(agentService)
	agentHandler.RegisterRoutes(cmdb)
	agentHandler.RegisterReportRoute(r)
	if len(registrars) > 0 && registrars[0] != nil {
		registrar := registrars[0]
		registrar.AddStarter("cmdb-webshell-sessions", cmdbModuleKey,
			func(context.Context) error { return nil },
			func() {
				ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
				defer cancel()
				_ = webshellService.Shutdown(ctx)
			})
		registrar.AddRunner("cmdb-schedule-scheduler", cmdbModuleKey,
			func(ctx context.Context) { scheduleService.RunLoop(ctx, schedule.DefaultTickInterval) }, nil)
		registrar.AddRunner("cmdb-recording-retention", cmdbModuleKey,
			func(ctx context.Context) { recordingService.RunRetention(ctx, time.Hour) }, nil)
		return nil
	}
	contracts.RegisterShutdownHook("cmdb-webshell-sessions", func(ctx context.Context) error {
		return webshellService.Shutdown(ctx)
	})
	scheduler := newBackgroundLoop()
	schedulerDone := make(chan struct{})
	go func() {
		defer close(schedulerDone)
		scheduleService.RunLoop(scheduler.ctx(), schedule.DefaultTickInterval)
	}()
	contracts.RegisterShutdownHook("cmdb-schedule-scheduler", func(ctx context.Context) error {
		scheduler.stop()
		select {
		case <-schedulerDone:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	})
	retention := newBackgroundLoop()
	retentionDone := make(chan struct{})
	go func() {
		defer close(retentionDone)
		recordingService.RunRetention(retention.ctx(), time.Hour)
	}()
	contracts.RegisterShutdownHook("cmdb-recording-retention", func(ctx context.Context) error {
		retention.stop()
		select {
		case <-retentionDone:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	})
	return nil
}

type backgroundLoop struct {
	ctxFn  func() context.Context
	cancel context.CancelFunc
}

func newBackgroundLoop() *backgroundLoop {
	ctx, cancel := context.WithCancel(context.Background())
	return &backgroundLoop{ctxFn: func() context.Context { return ctx }, cancel: cancel}
}

func (b *backgroundLoop) ctx() context.Context {
	if b == nil || b.ctxFn == nil {
		return context.Background()
	}
	return b.ctxFn()
}

func (b *backgroundLoop) stop() {
	if b != nil && b.cancel != nil {
		b.cancel()
	}
}
