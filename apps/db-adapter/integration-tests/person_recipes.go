package integration_tests

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

// GetRecipesByPersonIdTest expects the recipe created by CreateRecipeTest to be listed with its Created relationship.
func GetRecipesByPersonIdTest(dbAdapterUri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		status, body := doRecipeRequest(
			t, client, http.MethodGet, dbAdapterUri+"/person/"+recipeCreatorId+"/recipes", nil,
		)

		require.Equal(t, http.StatusOK, status)

		recipes, ok := body["recipes"].([]any)
		require.True(t, ok)
		require.Len(t, recipes, 1)
		require.InDelta(t, createdRecipeId, recipes[0].(map[string]any)["Id"], 0)

		relations, ok := body["recipeRelations"].([]any)
		require.True(t, ok)
		require.NotEmpty(t, relations)
		types := []any{}
		for _, relation := range relations {
			types = append(types, relation.(map[string]any)["Type"])
		}
		require.Contains(t, types, "Created")
	}
}
