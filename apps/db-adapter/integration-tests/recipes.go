package integration_tests

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

// Person that creates and manages the recipe in the recipe tests.
const recipeCreatorId = "6"

// Id of the recipe created by CreateRecipeTest, used by the following recipe tests.
var createdRecipeId float64

//go:embed payloads/create_recipe.json
var create_recipe []byte

//go:embed payloads/update_recipe.json
var update_recipe []byte

func recipeURL(dbAdapterUri string, suffix string) string {
	return fmt.Sprintf("%s/recipe/%d%s", dbAdapterUri, int(createdRecipeId), suffix)
}

func doRecipeRequest(
	t *testing.T, client *http.Client, method, url string, body []byte,
) (int, map[string]any) {
	t.Helper()

	req, err := http.NewRequestWithContext(t.Context(), method, url, bytes.NewBuffer(body))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-User-ID", recipeCreatorId)

	resp, err := client.Do(req)
	require.NoError(t, err)
	defer resp.Body.Close()

	var responseBody map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&responseBody)

	return resp.StatusCode, responseBody
}

func CreateRecipeTest(dbAdapterUri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		status, body := doRecipeRequest(
			t, client, http.MethodPost, dbAdapterUri+"/person/"+recipeCreatorId+"/recipes", create_recipe,
		)

		require.Equal(t, http.StatusCreated, status)
		id, ok := body["Id"].(float64)
		require.True(t, ok)
		createdRecipeId = id
		require.Equal(t, "Grandma's goulash", body["Props"].(map[string]any)["name"])
		require.Contains(t, body["Labels"], "Recipe")
	}
}

func GetRecipeByIdTest(dbAdapterUri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		status, body := doRecipeRequest(t, client, http.MethodGet, recipeURL(dbAdapterUri, ""), nil)

		require.Equal(t, http.StatusOK, status)
		require.InDelta(t, createdRecipeId, body["Id"], 0)
		props := body["Props"].(map[string]any)
		require.Equal(t, "Hungary", props["origin"])
		require.Len(t, props["photos"], 1)
	}
}

func UpdateRecipeTest(dbAdapterUri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		status, body := doRecipeRequest(
			t, client, http.MethodPatch, recipeURL(dbAdapterUri, ""), update_recipe,
		)

		require.Equal(t, http.StatusOK, status)
		props := body["Props"].(map[string]any)
		require.Equal(t, "Grandma's famous goulash", props["name"])
		require.Equal(t, "Hungary", props["origin"])
	}
}

func SoftDeleteRecipeTest(dbAdapterUri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		status, _ := doRecipeRequest(t, client, http.MethodDelete, recipeURL(dbAdapterUri, ""), nil)
		require.Equal(t, http.StatusOK, status)

		// A soft deleted recipe can not be read anymore.
		status, _ = doRecipeRequest(t, client, http.MethodGet, recipeURL(dbAdapterUri, ""), nil)
		require.Equal(t, http.StatusInternalServerError, status)
	}
}

func HardDeleteRecipeTest(dbAdapterUri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		status, _ := doRecipeRequest(
			t, client, http.MethodDelete, recipeURL(dbAdapterUri, "/hard-delete"), nil,
		)
		require.Equal(t, http.StatusOK, status)

		status, _ = doRecipeRequest(t, client, http.MethodGet, recipeURL(dbAdapterUri, ""), nil)
		require.Equal(t, http.StatusInternalServerError, status)
	}
}
