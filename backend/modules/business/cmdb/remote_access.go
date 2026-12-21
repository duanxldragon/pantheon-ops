package cmdb

import (
	"context"
	"errors"

	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/batch"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/command"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/filemanager"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/history"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/host"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/inspection"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/remote"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/schedule"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/script"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/cmdb/webshell"
	"github.com/duanxldragon/pantheon-base/backend/modules/business/shared/remoteaccess"
	"github.com/duanxldragon/pantheon-base/backend/pkg/contracts"
	"github.com/duanxldragon/pantheon-base/backend/pkg/database"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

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

	cmdb, err := contracts.TenantScopedBusinessGroup(r, cmdbRoutePath, contracts.BusinessTenantGroupOptions{
		DB: db, RDB: database.RDB, DataScope: true, PlatformScope: true,
	})
	if err != nil {
		return err
	}
	webshell.NewHandler(webshellService).RegisterRoutes(cmdb)
	filemanager.NewHandler(fileService).RegisterRoutes(cmdb)
	command.NewHandler(commandService).RegisterRoutes(cmdb)
	inspection.NewHandler(inspectionService).RegisterRoutes(cmdb)
	history.NewHandler(historyService).RegisterRoutes(cmdb)
	batch.NewHandler(batchService).RegisterRoutes(cmdb)
	script.NewHandler(scriptService).RegisterRoutes(cmdb)
	schedule.NewHandler(scheduleService).RegisterRoutes(cmdb)
	contracts.RegisterShutdownHook("cmdb-webshell-sessions", func(ctx context.Context) error {
		return webshellService.Shutdown(ctx)
	})
	schedulerCtx, stopScheduler := context.WithCancel(context.Background())
	schedulerDone := make(chan struct{})
	go func() {
		defer close(schedulerDone)
		scheduleService.RunLoop(schedulerCtx, schedule.DefaultTickInterval)
	}()
	contracts.RegisterShutdownHook("cmdb-schedule-scheduler", func(ctx context.Context) error {
		stopScheduler()
		select {
		case <-schedulerDone:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	})
	return nil
}
