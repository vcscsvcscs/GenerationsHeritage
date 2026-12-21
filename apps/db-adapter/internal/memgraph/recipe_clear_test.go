package memgraph

import (
	"context"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func TestRecipeNullProperties(t *testing.T) {
	t.Run("only explicit nulls of recipe properties", func(t *testing.T) {
		got, err := RecipeNullProperties([]byte(`{"name": null, "notes": "hi", "origin": null, "category": 0, "bogus": null, "photos": null}`))

		require.NoError(t, err)
		require.Equal(t, []string{"name", "origin", "photos"}, got)
	})

	t.Run("absent properties are not cleared", func(t *testing.T) {
		got, err := RecipeNullProperties([]byte(`{"name": "Pie"}`))

		require.NoError(t, err)
		require.Empty(t, got)
	})

	t.Run("null body", func(t *testing.T) {
		got, err := RecipeNullProperties([]byte(`null`))

		require.NoError(t, err)
		require.Empty(t, got)
	})

	t.Run("not an object", func(t *testing.T) {
		_, err := RecipeNullProperties([]byte(`[1]`))

		require.Error(t, err)
	})
}

func TestUpdateRecipeQuery(t *testing.T) {
	t.Run("no removals", func(t *testing.T) {
		query := UpdateRecipeQuery(nil)

		require.NotContains(t, query, "REMOVE")
		require.NotContains(t, query, "%s")
	})

	t.Run("removes allowlisted properties", func(t *testing.T) {
		query := UpdateRecipeQuery([]string{"origin", "name"})

		require.Contains(t, query, "REMOVE r.`name`, r.`origin`\nRETURN")
	})

	t.Run("property names that are not allowlisted never reach the query", func(t *testing.T) {
		query := UpdateRecipeQuery([]string{"name", "x` DETACH DELETE r //", "id"})

		require.Contains(t, query, "REMOVE r.`name`\n")
		require.NotContains(t, query, "DELETE")
		require.Equal(t, 1, strings.Count(query, "r.`"))
	})
}

func TestUpdateRecipeRemovesNulledProperties(t *testing.T) {
	mockTx := txRunning(
		UpdateRecipeQuery([]string{"name"}),
		map[string]any{"id": 123, "props": map[string]any{"notes": "n"}},
		recordResult([]string{"recipe"}, "r"),
	)
	notes := "n"

	result, err := UpdateRecipe(context.Background(), 123, &api.RecipeProperties{Notes: &notes}, []string{"name"})(mockTx)

	require.NoError(t, err)
	require.Equal(t, "r", result)
	require.Contains(t, UpdateRecipeQuery([]string{"name"}), "REMOVE r.`name`")
}
