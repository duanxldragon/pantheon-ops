package opsinit

import (
	"context"
	"errors"
	"sync"
)

type extensionDistributor interface {
	Start(context.Context) error
	Stop()
}

type extensionObserver interface {
	Start(context.Context)
	Stop()
}

func newCancelableLifecycle(parent context.Context) (context.Context, func()) {
	stopCh := make(chan struct{})
	ready := make(chan context.Context, 1)
	done := make(chan struct{})
	var stopOnce sync.Once
	go func() {
		defer close(done)
		ctx, cancel := context.WithCancel(parent)
		defer cancel()
		ready <- ctx
		select {
		case <-stopCh:
		case <-ctx.Done():
		}
	}()
	ctx := <-ready
	stop := func() {
		stopOnce.Do(func() {
			close(stopCh)
			<-done
		})
	}
	return ctx, stop
}

// startExtensionRuntime starts only after migration and provider wiring. Its
// cleanup joins the observer and stops the distributor, including partial
// startup failure. This is owned-component cleanup, not a Base shutdown hook.
func startExtensionRuntime(parent context.Context, distributor extensionDistributor, observer extensionObserver) (func(), error) {
	if parent == nil {
		return nil, errors.New("business.filedist.task.invalidContext")
	}
	if err := parent.Err(); err != nil {
		return nil, err
	}
	ctx, cancel := newCancelableLifecycle(parent)
	if err := distributor.Start(ctx); err != nil {
		cancel()
		distributor.Stop()
		return nil, err
	}
	observerDone := make(chan struct{})
	go func() {
		defer close(observerDone)
		observer.Start(ctx)
	}()
	var once sync.Once
	return func() {
		once.Do(func() {
			cancel()
			observer.Stop()
			<-observerDone
			distributor.Stop()
		})
	}, nil
}
