package auth

import (
	"fmt"
	"testing"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"
	memgraphMock "github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph/mock"
)

func recipeResult(creator any, allowedAdminIds ...int64) map[string]any {
	allowed := []any{}
	for _, id := range allowedAdminIds {
		allowed = append(allowed, map[string]any{"id": id, "name": "n"})
	}

	return map[string]any{
		"recipe":     dbtype.Node{ElementId: "3", Props: map[string]any{"allow_admin_access": allowed}},
		"creator_id": creator,
	}
}

func failingSession() *memgraphMock.SessionWithContext {
	session := new(memgraphMock.SessionWithContext)
	session.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(nil, fmt.Errorf("no permission"))

	return session
}

func TestCouldManageRecipe(t *testing.T) {
	ctx := t.Context()

	t.Run("creator", func(t *testing.T) {
		require.NoError(t, CouldManageRecipe(ctx, failingSession(), recipeResult(int64(1)), 1))
	})

	t.Run("listed in allow_admin_access", func(t *testing.T) {
		require.NoError(t, CouldManageRecipe(ctx, failingSession(), recipeResult(int64(1), 5), 5))
	})

	t.Run("admin of the creator", func(t *testing.T) {
		session := new(memgraphMock.SessionWithContext)
		session.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(map[string]any{}, nil)
		require.NoError(t, CouldManageRecipe(ctx, session, recipeResult(int64(1)), 2))
	})

	t.Run("stranger", func(t *testing.T) {
		require.Error(t, CouldManageRecipe(ctx, failingSession(), recipeResult(int64(1)), 2))
	})

	t.Run("no creator and not listed", func(t *testing.T) {
		require.Error(t, CouldManageRecipe(ctx, failingSession(), recipeResult(nil), 2))
	})

	t.Run("invalid lookup result", func(t *testing.T) {
		require.Error(t, CouldManageRecipe(ctx, failingSession(), "nope", 2))
		require.Error(t, CouldManageRecipe(ctx, failingSession(), map[string]any{"recipe": 1}, 2))
	})
}

func TestCouldSeeRecipe(t *testing.T) {
	ctx := t.Context()

	t.Run("manager", func(t *testing.T) {
		require.NoError(t, CouldSeeRecipe(ctx, failingSession(), recipeResult(int64(1)), 1))
	})

	t.Run("no creator and not listed", func(t *testing.T) {
		require.Error(t, CouldSeeRecipe(ctx, failingSession(), recipeResult(nil), 2))
	})

	t.Run("stranger", func(t *testing.T) {
		require.Error(t, CouldSeeRecipe(ctx, failingSession(), recipeResult(int64(1)), 2))
	})

	t.Run("invalid lookup result", func(t *testing.T) {
		require.Error(t, CouldSeeRecipe(ctx, failingSession(), "nope", 2))
	})
}
