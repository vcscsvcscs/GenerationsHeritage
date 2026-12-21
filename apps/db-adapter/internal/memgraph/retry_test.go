package memgraph

import (
	"context"
	"testing"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/stretchr/testify/require"
)

func TestRetryQuickly(t *testing.T) {
	collision := &neo4j.Neo4jError{Code: "Memgraph.TransientError.MemgraphError.MemgraphError"}
	require.True(t, neo4j.IsRetryable(collision))
	require.False(t, neo4j.IsRetryable(collisionError{collision}), "the driver must not retry by itself")
	run := func(work neo4j.ManagedTransactionWork) (any, error) { return work(nil) }

	t.Run("retries collisions", func(t *testing.T) {
		attempts := 0
		res, err := RetryQuickly(t.Context(), func(neo4j.ManagedTransaction) (any, error) {
			attempts++
			if attempts < 3 {
				return nil, collision
			}

			return "done", nil
		}, run)
		require.NoError(t, err)
		require.Equal(t, "done", res)
		require.Equal(t, 3, attempts)
	})

	t.Run("does not retry other errors", func(t *testing.T) {
		attempts := 0
		_, err := RetryQuickly(t.Context(), func(neo4j.ManagedTransaction) (any, error) {
			attempts++

			return nil, ErrForbidden
		}, run)
		require.ErrorIs(t, err, ErrForbidden)
		require.Equal(t, 1, attempts)
	})

	t.Run("stops at the deadline", func(t *testing.T) {
		ctx, cancel := context.WithTimeout(t.Context(), 60*time.Millisecond)
		defer cancel()
		start := time.Now()
		_, err := RetryQuickly(ctx, func(neo4j.ManagedTransaction) (any, error) { return nil, collision }, run)
		require.ErrorIs(t, err, context.DeadlineExceeded)
		require.Less(t, time.Since(start), time.Second)
	})
}
