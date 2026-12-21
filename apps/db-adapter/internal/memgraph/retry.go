package memgraph

import (
	"context"
	"errors"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
)

const retryPause = 25 * time.Millisecond

// collisionError hides a retryable error from the driver, so that RetryQuickly can handle it.
// It must not have an Unwrap method: the driver would find the error inside.
type collisionError struct{ error }

// RetryQuickly passes work to execute, and does so again after a short pause when it collided with another
// transaction. The driver would wait for seconds first, which is longer than a request may take.
// One of the colliding transactions always succeeds, so a retry only waits for those ahead of it.
func RetryQuickly(
	ctx context.Context, work neo4j.ManagedTransactionWork,
	execute func(work neo4j.ManagedTransactionWork) (any, error),
) (any, error) {
	for {
		res, err := execute(func(tx neo4j.ManagedTransaction) (any, error) {
			res, err := work(tx)
			if err != nil && ctx.Err() == nil && neo4j.IsRetryable(err) {
				return nil, collisionError{err}
			}

			return res, err
		})

		var collision collisionError
		if !errors.As(err, &collision) {
			return res, err
		}

		select {
		case <-ctx.Done():
			return nil, errors.Join(ctx.Err(), collision.error)
		case <-time.After(retryPause):
		}
	}
}
