package memgraph

import (
	"context"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// DeleteAccount removes the user with everything that is only theirs and returns *api.DeletedContent.
// It returns ErrNotFound if there is no such person anymore.
func DeleteAccount(ctx context.Context, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := requireOwnLogin(ctx, tx, userId, userId); err != nil {
			return nil, err
		}

		// Their comments, admin links and own requests go with the node, but not the requests they made for others.
		if _, err := tx.Run(ctx, DeleteRequestsByRequesterCypherQuery, map[string]any{"userId": userId}); err != nil {
			return nil, err
		}

		// The hard delete only takes soft deleted people.
		if _, err := tx.Run(ctx, SoftDeletePersonCypherQuery, map[string]any{"id": userId}); err != nil {
			return nil, err
		}

		deleted, err := hardDelete(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		return deletedContent(deleted), nil
	}
}

func deletedContent(deleted *HardDeleted) *api.DeletedContent {
	content := &api.DeletedContent{DeletedLifeEvents: []string{}, DeletedRecipes: []int{}}
	for _, raw := range deleted.Events {
		if id, ok := raw.(string); ok {
			content.DeletedLifeEvents = append(content.DeletedLifeEvents, id)
		}
	}
	for _, raw := range deleted.Recipes {
		if id, ok := raw.(int64); ok {
			content.DeletedRecipes = append(content.DeletedRecipes, int(id))
		}
	}

	return content
}
