package memgraph

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	testifymock "github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func recordResult(keys []string, values ...any) *mock.Result {
	mockResult := new(mock.Result)
	mockResult.On("Peek", context.Background()).Return(true)
	mockResult.On("Single", context.Background()).Return(&neo4j.Record{Keys: keys, Values: values}, nil)

	return mockResult
}

func emptyResult() *mock.Result {
	mockResult := new(mock.Result)
	mockResult.On("Peek", context.Background()).Return(false)
	mockResult.On("Err").Return(nil)

	return mockResult
}

func txRunning(query string, params any, result *mock.Result) *mock.Transaction {
	mockTx := new(mock.Transaction)
	mockTx.On("Run", context.Background(), query, params).Return(result, nil)

	return mockTx
}

func TestSingleOrNotFound(t *testing.T) {
	t.Run("returns the record", func(t *testing.T) {
		record, err := singleOrNotFound(context.Background(), recordResult([]string{"k"}, "v"))

		require.NoError(t, err)
		require.Equal(t, map[string]any{"k": "v"}, record.AsMap())
	})

	t.Run("empty result is not found", func(t *testing.T) {
		_, err := singleOrNotFound(context.Background(), emptyResult())

		require.ErrorIs(t, err, ErrNotFound)
	})

	t.Run("result error is returned", func(t *testing.T) {
		mockResult := new(mock.Result)
		mockResult.On("Peek", context.Background()).Return(false)
		mockResult.On("Err").Return(errors.New("stream error"))

		_, err := singleOrNotFound(context.Background(), mockResult)

		require.EqualError(t, err, "stream error")
		require.NotErrorIs(t, err, ErrNotFound)
	})
}

func TestGetRecipe(t *testing.T) {
	params := map[string]any{"recipeId": 2, "userId": 1}

	t.Run("success", func(t *testing.T) {
		mockTx := txRunning(GetRecipeByIdCypherQuery, params, recordResult([]string{"recipe", "can_edit"}, "recipeValue", true))

		result, err := GetRecipe(context.Background(), 2, 1)(mockTx)

		require.NoError(t, err)
		require.Equal(t, map[string]any{"recipe": "recipeValue", "can_edit": true}, result)
	})

	t.Run("not found", func(t *testing.T) {
		result, err := GetRecipe(context.Background(), 2, 1)(txRunning(GetRecipeByIdCypherQuery, params, emptyResult()))

		require.ErrorIs(t, err, ErrNotFound)
		require.Nil(t, result)
	})

	t.Run("run error", func(t *testing.T) {
		mockTx := new(mock.Transaction)
		mockTx.On("Run", context.Background(), GetRecipeByIdCypherQuery, params).Return(nil, errors.New("run error"))

		result, err := GetRecipe(context.Background(), 2, 1)(mockTx)

		require.EqualError(t, err, "run error")
		require.Nil(t, result)
	})
}

func TestUpdateAndSoftDeleteRecipeNotFound(t *testing.T) {
	t.Run("update", func(t *testing.T) {
		mockTx := txRunning(UpdateRecipeQuery(nil), map[string]any{"id": 123, "props": map[string]any{}}, emptyResult())

		_, err := UpdateRecipe(context.Background(), 123, &api.RecipeProperties{}, nil)(mockTx)

		require.ErrorIs(t, err, ErrNotFound)
	})

	t.Run("soft delete of an already deleted recipe", func(t *testing.T) {
		mockTx := txRunning(SoftDeleteRecipeCypherQuery, map[string]any{"id": 123}, emptyResult())

		_, err := SoftDeleteRecipe(context.Background(), 123)(mockTx)

		require.ErrorIs(t, err, ErrNotFound)
	})
}

func TestGetFamilyCookbook(t *testing.T) {
	query := fmt.Sprintf(GetFamilyCookbookCypherQueryTemplate, 3)
	params := map[string]any{"id": 7}

	t.Run("embeds the distance in the query", func(t *testing.T) {
		require.Contains(t, query, "*BFS ..3")
		require.NotContains(t, query, "*1..", "unbounded path enumeration is exponential, BFS must be used")
		require.NotContains(t, query, "%d")
	})

	t.Run("success", func(t *testing.T) {
		mockTx := txRunning(query, params, recordResult([]string{"entries"}, []any{"entry"}))

		result, err := GetFamilyCookbook(context.Background(), 7, 3)(mockTx)

		require.NoError(t, err)
		require.Equal(t, map[string]any{"entries": []any{"entry"}}, result)
	})

	t.Run("single error", func(t *testing.T) {
		mockResult := new(mock.Result)
		mockResult.On("Single", context.Background()).Return(nil, errors.New("single error"))

		result, err := GetFamilyCookbook(context.Background(), 7, 3)(txRunning(query, params, mockResult))

		require.EqualError(t, err, "single error")
		require.Nil(t, result)
	})
}

func TestCouldManageRecipe(t *testing.T) {
	params := map[string]any{"recipeId": 2, "userId": 1}

	t.Run("allowed", func(t *testing.T) {
		mockTx := txRunning(CouldManageRecipeCypherQuery, params, recordResult([]string{"r"}, "recipeValue"))

		result, err := CouldManageRecipe(context.Background(), 2, 1)(mockTx)

		require.NoError(t, err)
		require.Equal(t, map[string]any{"r": "recipeValue"}, result)
	})

	t.Run("denied", func(t *testing.T) {
		mockResult := new(mock.Result)
		mockResult.On("Single", context.Background()).Return(nil, errors.New("no records"))

		result, err := CouldManageRecipe(context.Background(), 2, 1)(txRunning(CouldManageRecipeCypherQuery, params, mockResult))

		require.EqualError(t, err, "user 1 does not have permission to manage recipe 2")
		require.Nil(t, result)
	})
}

func TestCouldSeeRecipe(t *testing.T) {
	query := fmt.Sprintf(CouldSeeRecipeCypherQueryTemplate, MaxCookbookDistance)
	params := map[string]any{"recipeId": 2, "userId": 1}

	t.Run("reaches as far as the cookbook does", func(t *testing.T) {
		require.Contains(t, query, fmt.Sprintf("*BFS ..%d", MaxCookbookDistance))
		require.NotContains(t, query, "*1..", "unbounded path enumeration is exponential, BFS must be used")
	})

	t.Run("allowed", func(t *testing.T) {
		mockTx := txRunning(query, params, recordResult([]string{"r"}, "recipeValue"))

		result, err := CouldSeeRecipe(context.Background(), 2, 1)(mockTx)

		require.NoError(t, err)
		require.Equal(t, map[string]any{"r": "recipeValue"}, result)
	})

	t.Run("denied", func(t *testing.T) {
		mockResult := new(mock.Result)
		mockResult.On("Single", context.Background()).Return(nil, errors.New("no records"))

		result, err := CouldSeeRecipe(context.Background(), 2, 1)(txRunning(query, params, mockResult))

		require.EqualError(t, err, "user 1 does not have permission to see recipe 2")
		require.Nil(t, result)
	})
}

// personProjectionsAreTrimmed asserts a person projection in query exposes nothing but id, first_name and last_name.
func personProjectionsAreTrimmed(t *testing.T, name, query string) {
	t.Helper()

	for _, leaked := range []string{"born", "died", "profile_picture", "biological_sex", "middle_name", "aliases", "labels"} {
		require.NotContains(t, query, leaked, "%s must not return %s", name, leaked)
	}
	require.Contains(t, query, "first_name")
	require.Contains(t, query, "last_name")
}

func TestRecipeQueriesOnlyReturnPersonIdAndName(t *testing.T) {
	personProjectionsAreTrimmed(t, "cookbook", GetFamilyCookbookCypherQueryTemplate)
	personProjectionsAreTrimmed(t, "variations", GetRecipeVariationsCypherQueryTemplate)
	personProjectionsAreTrimmed(t, "comments", GetRecipeCommentsCypherQuery)
	personProjectionsAreTrimmed(t, "comment on recipe", CommentOnRecipeCypherQuery)
	personProjectionsAreTrimmed(t, "update recipe comment", UpdateRecipeCommentCypherQuery)
}

func TestGetRecipeVariationsFiltersByViewerVisibility(t *testing.T) {
	query := fmt.Sprintf(GetRecipeVariationsCypherQueryTemplate, MaxCookbookDistance)

	require.Contains(t, query, "id(viewer) = $userId")
	require.Contains(t, query, "(viewer)-[:Admin]->(managed:Person)")
	require.Contains(t, query, fmt.Sprintf("*BFS ..%d", MaxCookbookDistance))
	require.Contains(t, query, "member IN visibleTo", "each variation must be liked or created by someone the viewer can see")
	require.NotContains(t, query, "%d")
}

func TestCommentOnRecipeResetsEdited(t *testing.T) {
	require.Contains(t, CommentOnRecipeCypherQuery, "c.edited = null")
}

func TestCreateOnMissingNodeIsNotFound(t *testing.T) {
	t.Run("recipe for a missing person", func(t *testing.T) {
		mockTx := txRunning(CreateRecipeWithRelationshipCypherQuery, testifymock.Anything, emptyResult())

		_, err := CreateRecipeForPerson(context.Background(), 1, &api.RecipeProperties{}, nil)(mockTx)

		require.ErrorIs(t, err, ErrNotFound)
	})

	t.Run("recipe relationship", func(t *testing.T) {
		mockTx := txRunning(CreateRecipeRelationshipCypherQuery, testifymock.Anything, emptyResult())

		_, err := CreateRecipeRelationship(context.Background(), 1, 2, nil)(mockTx)

		require.ErrorIs(t, err, ErrNotFound)
	})

	t.Run("recipe variation", func(t *testing.T) {
		mockTx := txRunning(CreateRecipeVariationCypherQuery, testifymock.Anything, emptyResult())

		_, err := CreateRecipeVariation(context.Background(), 2, 1, &api.RecipeProperties{}, "", nil)(mockTx)

		require.ErrorIs(t, err, ErrNotFound)
	})

	t.Run("comment", func(t *testing.T) {
		mockTx := txRunning(CommentOnRecipeCypherQuery, testifymock.Anything, emptyResult())

		_, err := CommentOnRecipe(context.Background(), 1, 2, "hi")(mockTx)

		require.ErrorIs(t, err, ErrNotFound)
	})
}
