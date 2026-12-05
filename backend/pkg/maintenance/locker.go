package maintenance

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"time"

	"github.com/redis/go-redis/v9"
)

// DistributedLocker serializes periodic maintenance sweeps across multi-replica
// deployments so only one replica executes a given task at a time.
type DistributedLocker interface {
	Acquire(ctx context.Context, key string, ttl time.Duration) (release func(context.Context), acquired bool, err error)
}

const releaseLockLua = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
	return redis.call("DEL", KEYS[1])
end
return 0
`

type redisDistributedLocker struct {
	client *redis.Client
	prefix string
}

// NewRedisLocker builds a Redis SET NX PX + Lua CAS locker.
func NewRedisLocker(client *redis.Client) DistributedLocker {
	if client == nil {
		return nil
	}
	return &redisDistributedLocker{
		client: client,
		prefix: "pantheon:maint:lock:",
	}
}

func (l *redisDistributedLocker) Acquire(ctx context.Context, key string, ttl time.Duration) (func(context.Context), bool, error) {
	if l == nil || l.client == nil {
		return func(context.Context) {
			// No-op release when no Redis client is configured.
		}, true, nil
	}
	if ttl <= 0 {
		ttl = 5 * time.Minute
	}
	if ctx == nil {
		ctx = context.Background()
	}
	var raw [16]byte
	_, _ = rand.Read(raw[:])
	token := hex.EncodeToString(raw[:])
	fullKey := l.prefix + key

	ok, err := l.client.SetNX(ctx, fullKey, token, ttl).Result()
	if err != nil {
		return nil, false, err
	}
	if !ok {
		return nil, false, nil
	}
	release := func(releaseCtx context.Context) {
		if releaseCtx == nil {
			releaseCtx = context.Background()
		}
		cleanCtx, cancel := context.WithTimeout(releaseCtx, 3*time.Second)
		defer cancel()
		_ = l.client.Eval(cleanCtx, releaseLockLua, []string{fullKey}, token).Err()
	}
	return release, true, nil
}
