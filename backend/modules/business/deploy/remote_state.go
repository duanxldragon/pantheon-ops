package deploy

import (
	"errors"

	"github.com/duanxldragon/pantheon-base/backend/pkg/common"
	"gorm.io/gorm"
)

var errRemoteStateUnknown = errors.New("business.deploy.taskHost.remoteStateUnknown")

func (state lockedDeployment) hasRemoteCommand(hostID, attemptID uint64) bool {
	for _, lease := range state.leases {
		if lease.HostID == hostID && lease.TaskID == state.task.ID && lease.RemoteAttemptID == attemptID {
			return true
		}
	}
	return false
}

// Persist the command boundary before dispatch so an expired lease or process
// restart cannot admit another command until the outcome has been confirmed.
func (s *DeployService) setRemoteCommandInFlight(inFlight bool) error {
	o := s.ownership
	if o == nil {
		return errExecutionOwnership
	}
	return s.fencedTransaction(o.taskID, func(tx *gorm.DB, state lockedDeployment) error {
		from, to := o.attemptID, uint64(0)
		if inFlight {
			if state.task.Status != TaskStatusRunning {
				return errExecutionInterrupted
			}
			from, to = 0, o.attemptID
		}
		update := tx.Model(&DeployHostLease{}).
			Where("host_id = ? AND task_id = ? AND owner = ? AND remote_attempt_id = ?", o.physicalHostID, o.taskID, o.taskLeaseOwner, from).
			UpdateColumn("remote_attempt_id", to)
		if update.Error != nil {
			return update.Error
		}
		if update.RowsAffected != 1 {
			return errRemoteStateUnknown
		}
		return nil
	})
}

func (s *DeployService) taskHostHint(tx *gorm.DB, id uint64, host *DeployTaskHost) error {
	tasks := s.scoped(tx.Model(&DeployTask{})).Select("id")
	return tx.Where("id = ? AND task_id IN (?)", id, tasks).First(host).Error
}

func (s *DeployService) taskHostDetails(taskID uint64, hosts []DeployTaskHost) ([]TaskHostResponse, error) {
	responses := make([]TaskHostResponse, 0, len(hosts))
	if len(hosts) == 0 {
		return responses, nil
	}
	var leases []DeployHostLease
	if err := s.db.Where("task_id = ? AND remote_attempt_id <> 0", taskID).Find(&leases).Error; err != nil {
		return nil, err
	}
	remote := make(map[uint64]uint64, len(leases))
	for _, lease := range leases {
		remote[lease.HostID] = lease.RemoteAttemptID
	}
	for i := range hosts {
		row := taskHostToResponse(&hosts[i])
		if hosts[i].Status == TaskHostStatusFailed {
			row.RemoteAttemptID = remote[hosts[i].HostID]
		}
		responses = append(responses, row)
	}
	return responses, nil
}

// The existing mark-result permission authorizes an operator's confirmation.
// The attempt ID binds that acknowledgement to the unresolved command.
func (s *DeployService) confirmRemoteStopped(hostID uint64, req MarkHostResultRequest, actor string, scope *common.DataScopeReq) (*TaskHostResponse, error) {
	if req.Status != TaskHostStatusFailed {
		return nil, errors.New("business.deploy.taskHost.invalidResultState")
	}
	var response TaskHostResponse
	err := s.deploymentTransaction(func(tx *gorm.DB) error {
		var hint DeployTaskHost
		if err := s.taskHostHint(tx, hostID, &hint); err != nil {
			return err
		}
		state, err := lockDeployment(tx, hint.TaskID)
		if err != nil {
			return err
		}
		inner := s.targetTransactionService(tx, s.cmdbCapability)
		for _, host := range state.hosts {
			if host.ID != hostID || host.Status != TaskHostStatusFailed || !state.hasRemoteCommand(host.HostID, req.RemoteAttemptID) {
				continue
			}
			visible, err := inner.visibleTaskHosts([]DeployTaskHost{host}, scope)
			if err != nil {
				return err
			}
			if len(visible) != 1 {
				return errDeployTaskForbidden
			}
			for _, attempt := range state.attempts {
				if attempt.ID == req.RemoteAttemptID && attempt.TaskHostID == hostID && attempt.Status == TaskHostStatusFailed {
					result := tx.Where("host_id = ? AND task_id = ? AND remote_attempt_id = ?", host.HostID, hint.TaskID, req.RemoteAttemptID).Delete(&DeployHostLease{})
					if result.Error != nil {
						return result.Error
					}
					if result.RowsAffected != 1 {
						return errExecutionOwnership
					}
					response = taskHostToResponse(&host)
					response.ExecutionVersion = taskExecutionVersion(&state.task)
					return appendTaskEventTx(tx, taskEventInput{taskID: hint.TaskID, taskHostID: hostID, eventType: "host.remote_stopped_confirmed", actor: actor, reason: truncateDeployLog(req.ErrorMessage, 256)})
				}
			}
		}
		return errExecutionOwnership
	})
	if err != nil {
		return nil, err
	}
	return &response, nil
}
