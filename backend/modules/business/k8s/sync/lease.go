package sync

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Distributed sync lease validation errors.
var (
	ErrLeaseKeyEmpty    = errors.New("sync.lease.key_empty")
	ErrLeaseHolderEmpty = errors.New("sync.lease.holder_empty")
)

// LeaseManager provides single-cluster / single-source distributed mutual
// exclusion backed by MySQL CAS (`biz_sync_lease`) with monotonic fencing
// tokens and optional Redis fast-path coordination.
type LeaseManager struct {
	db  *gorm.DB
	rdb *redis.Client
	now func() time.Time
}

// NewLeaseManager constructs a distributed lease manager. rdb is optional; DB
// CAS is always the durable fencing authority.
func NewLeaseManager(db *gorm.DB, rdb *redis.Client) *LeaseManager {
	return &LeaseManager{
		db:  db,
		rdb: rdb,
		now: func() time.Time { return time.Now().UTC() },
	}
}

// ClusterLeaseKey formats the canonical lease key for a sync source / cluster.
func ClusterLeaseKey(tenantID, sourceID, clusterID uint64) string {
	if clusterID > 0 {
		return fmt.Sprintf("sync:tenant:%d:cluster:%d", tenantID, clusterID)
	}
	return fmt.Sprintf("sync:tenant:%d:source:%d", tenantID, sourceID)
}

// Acquire attempts to acquire or re-enter the lease for `key` under `holderID`
// for `ttl`. Returns (fencingToken, true, nil) on success, or (0, false, nil)
// when another replica currently holds a live lease.
func (m *LeaseManager) Acquire(ctx context.Context, key, holderID string, ttl time.Duration) (uint64, bool, error) {
	if m == nil || m.db == nil {
		return 0, false, errors.New("database.not_initialized")
	}
	key = strings.TrimSpace(key)
	holderID = strings.TrimSpace(holderID)
	if key == "" {
		return 0, false, ErrLeaseKeyEmpty
	}
	if holderID == "" {
		return 0, false, ErrLeaseHolderEmpty
	}
	if ttl <= 0 {
		ttl = 60 * time.Second
	}

	now := m.now()
	expiresAt := now.Add(ttl)

	// Optional Redis fast-path guard when configured.
	if m.rdb != nil {
		redisKey := "pantheon:sync:lease:" + key
		ok, err := m.rdb.SetNX(ctx, redisKey, holderID, ttl).Result()
		if err == nil && !ok {
			existingHolder, getErr := m.rdb.Get(ctx, redisKey).Result()
			if getErr == nil && existingHolder != holderID {
				return 0, false, nil
			}
		}
	}

	// Step 1: Try atomic CAS takeover of an expired lease or renewal by the same holder.
	res := m.db.WithContext(ctx).Model(&SyncLease{}).
		Where("lease_key = ? AND (expires_at < ? OR holder_id = ?)", key, now, holderID).
		Updates(map[string]any{
			"holder_id":     holderID,
			"fencing_token": gorm.Expr("fencing_token + 1"),
			"expires_at":    expiresAt,
			"updated_at":    now,
		})
	if res.Error != nil {
		return 0, false, res.Error
	}
	if res.RowsAffected == 1 {
		var row SyncLease
		if err := m.db.WithContext(ctx).Where("lease_key = ? AND holder_id = ?", key, holderID).First(&row).Error; err != nil {
			return 0, false, err
		}
		return row.FencingToken, true, nil
	}

	// Step 2: Try atomic insert if no lease row exists yet (ON DUPLICATE KEY DO NOTHING).
	newLease := SyncLease{
		LeaseKey:     key,
		HolderID:     holderID,
		FencingToken: 1,
		ExpiresAt:    expiresAt,
		UpdatedAt:    now,
	}
	insertRes := m.db.WithContext(ctx).
		Clauses(clause.OnConflict{DoNothing: true}).
		Create(&newLease)
	if insertRes.Error != nil {
		return 0, false, insertRes.Error
	}
	if insertRes.RowsAffected == 1 {
		return newLease.FencingToken, true, nil
	}

	// Row exists and is currently held by another live replica.
	return 0, false, nil
}

// Renew extends an active lease held by holderID with matching fencingToken.
func (m *LeaseManager) Renew(ctx context.Context, key, holderID string, fencingToken uint64, ttl time.Duration) (bool, error) {
	if m == nil || m.db == nil {
		return false, errors.New("database.not_initialized")
	}
	if ttl <= 0 {
		ttl = 60 * time.Second
	}
	now := m.now()
	res := m.db.WithContext(ctx).Model(&SyncLease{}).
		Where("lease_key = ? AND holder_id = ? AND fencing_token = ?", key, holderID, fencingToken).
		Updates(map[string]any{
			"expires_at": now.Add(ttl),
			"updated_at": now,
		})
	if res.Error != nil {
		return false, res.Error
	}
	if res.RowsAffected == 1 && m.rdb != nil {
		_ = m.rdb.Expire(ctx, "pantheon:sync:lease:"+key, ttl).Err()
	}
	return res.RowsAffected == 1, nil
}

// Release frees the lease if and only if it is currently owned by holderID.
func (m *LeaseManager) Release(ctx context.Context, key, holderID string) error {
	if m == nil || m.db == nil {
		return nil
	}
	err := m.db.WithContext(ctx).
		Where("lease_key = ? AND holder_id = ?", key, holderID).
		Delete(&SyncLease{}).Error
	if m.rdb != nil {
		redisKey := "pantheon:sync:lease:" + key
		if existing, getErr := m.rdb.Get(ctx, redisKey).Result(); getErr == nil && existing == holderID {
			_ = m.rdb.Del(ctx, redisKey).Err()
		}
	}
	return err
}
