package integration_tests

import (
	_ "embed"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

//go:embed payloads/recipe_relationship.json
var recipe_relationship []byte

func CreateRecipeRelationshipTest(dbAdapterUri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		status, body := doRecipeRequest(
			t, client, http.MethodPost, recipeURL(dbAdapterUri, "/relationship"), recipe_relationship,
		)

		require.Equal(t, http.StatusOK, status)
		require.Equal(t, "Likes", body["Type"])
		require.Equal(t, true, body["Props"].(map[string]any)["favourite"]) //nolint:misspell // API field name

		status, body = doRecipeRequest(
			t, client, http.MethodGet, dbAdapterUri+"/person/"+recipeCreatorId+"/recipes", nil,
		)
		require.Equal(t, http.StatusOK, status)
		types := []any{}
		for _, relation := range body["recipeRelations"].([]any) {
			types = append(types, relation.(map[string]any)["Type"])
		}
		require.Contains(t, types, "Likes")
		require.Len(t, body["recipes"], 1)
	}
}

func DeleteRecipeRelationshipTest(dbAdapterUri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		status, _ := doRecipeRequest(
			t, client, http.MethodDelete,
			recipeURL(dbAdapterUri, "/relationship?personId="+recipeCreatorId), nil,
		)
		require.Equal(t, http.StatusOK, status)

		_, body := doRecipeRequest(
			t, client, http.MethodGet, dbAdapterUri+"/person/"+recipeCreatorId+"/recipes", nil,
		)
		for _, relation := range body["recipeRelations"].([]any) {
			require.NotEqual(t, "Likes", relation.(map[string]any)["Type"])
		}
	}
}
