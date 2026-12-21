package memgraph

import (
	"context"
	"errors"
	"testing"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	mmock "github.com/stretchr/testify/mock"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// recipeCase describes one memgraph function taking a transaction and its expected behavior.
type recipeCase struct {
	work     func(ctx context.Context) neo4j.ManagedTransactionWork
	params   map[string]any
	record   *neo4j.Record
	expected any
	query    string
	name     string
	single   bool
}

const (
	nodeValue       = "node"
	keyRecipe       = "recipe"
	keyRelationship = "relationship"
)

func runRecipeCases(t *testing.T, cases []recipeCase) {
	t.Helper()
	ctx := context.Background()

	for _, tc := range cases {
		t.Run(tc.name+" success", func(t *testing.T) {
			tx := new(mock.Transaction)
			res := new(mock.Result)
			if tc.single {
				res.On("Single", ctx).Return(tc.record, nil)
			} else {
				res.On("Peek", ctx).Return(false, nil)
			}
			tx.On("Run", ctx, tc.query, tc.params).Return(res, nil)

			got, err := tc.work(ctx)(tx)
			require.NoError(t, err)
			require.Equal(t, tc.expected, got)
		})

		t.Run(tc.name+" run error", func(t *testing.T) {
			tx := new(mock.Transaction)
			tx.On("Run", ctx, tc.query, tc.params).Return(nil, errors.New("run error"))

			got, err := tc.work(ctx)(tx)
			require.EqualError(t, err, "run error")
			require.Nil(t, got)
		})

		if tc.single {
			t.Run(tc.name+" single error", func(t *testing.T) {
				tx := new(mock.Transaction)
				res := new(mock.Result)
				res.On("Single", ctx).Return(nil, errors.New("single error"))
				tx.On("Run", ctx, tc.query, tc.params).Return(res, nil)

				got, err := tc.work(ctx)(tx)
				require.EqualError(t, err, "single error")
				require.Nil(t, got)
			})
		} else {
			t.Run(tc.name+" unexpected record", func(t *testing.T) {
				tx := new(mock.Transaction)
				res := new(mock.Result)
				res.On("Peek", ctx).Return(true, nil)
				tx.On("Run", ctx, tc.query, tc.params).Return(res, nil)

				got, err := tc.work(ctx)(tx)
				require.Error(t, err)
				require.Nil(t, got)
			})
		}
	}
}

func TestRecipeFunctions(t *testing.T) {
	props := &api.RecipeProperties{Name: api.StringPtr("Goulash")}
	propsMap := map[string]any{"name": "Goulash"}
	likes := &api.LikesProperties{Favourite: api.BoolPtr(true)} //nolint:misspell // generated field name
	recipeRecord := &neo4j.Record{Values: []any{nodeValue}, Keys: []string{keyRecipe}}
	mapRecord := &neo4j.Record{Values: []any{nodeValue, int64(1)}, Keys: []string{keyRecipe, "creator_id"}}
	likesRecord := &neo4j.Record{Values: []any{"rel"}, Keys: []string{keyRelationship}}

	runRecipeCases(t, []recipeCase{
		{
			name:     "CreateRecipe",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return CreateRecipe(ctx, 1, props) },
			query:    CreateRecipeCypherQuery,
			params:   map[string]any{"id": 1, "Recipe": propsMap},
			single:   true,
			record:   recipeRecord,
			expected: nodeValue,
		},
		{
			name:     "GetRecipeById",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return GetRecipeById(ctx, 2, true) },
			query:    GetRecipeByIdCypherQuery,
			params:   map[string]any{"id": 2, "includeDeleted": true},
			single:   true,
			record:   mapRecord,
			expected: map[string]any{keyRecipe: nodeValue, "creator_id": int64(1)},
		},
		{
			name:     "GetRecipesByPersonId",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return GetRecipesByPersonId(ctx, 1) },
			query:    GetRecipesByPersonIdCypherQuery,
			params:   map[string]any{"id": 1},
			single:   true,
			record:   recipeRecord,
			expected: map[string]any{keyRecipe: nodeValue},
		},
		{
			name:     "UpdateRecipe",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return UpdateRecipe(ctx, 2, props) },
			query:    UpdateRecipeCypherQuery,
			params:   map[string]any{"id": 2, paramProps: propsMap},
			single:   true,
			record:   recipeRecord,
			expected: nodeValue,
		},
		{
			name:     "SoftDeleteRecipe",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return SoftDeleteRecipe(ctx, 2) },
			query:    SoftDeleteRecipeCypherQuery,
			params:   map[string]any{"id": 2},
			single:   true,
			record:   recipeRecord,
			expected: map[string]any{keyRecipe: nodeValue},
		},
		{
			name:   "HardDeleteRecipe",
			work:   func(ctx context.Context) neo4j.ManagedTransactionWork { return HardDeleteRecipe(ctx, 2) },
			query:  HardDeleteRecipeCypherQuery,
			params: map[string]any{"id": 2},
		},
		{
			name:  "CreateRecipeLikes",
			work:  func(ctx context.Context) neo4j.ManagedTransactionWork { return CreateRecipeLikes(ctx, 1, 2, likes) },
			query: CreateRecipeLikesCypherQuery,
			params: map[string]any{
				paramId1: 1, paramId2: 2, keyRelationship: map[string]any{"favourite": true}, //nolint:misspell // API field name
			},
			single:   true,
			record:   likesRecord,
			expected: "rel",
		},
		{
			name:   "DeleteRecipeLikes",
			work:   func(ctx context.Context) neo4j.ManagedTransactionWork { return DeleteRecipeLikes(ctx, 1, 2) },
			query:  DeleteRecipeLikesCypherQuery,
			params: map[string]any{paramId1: 1, paramId2: 2},
		},
	})
}

func TestRecipeKeyMissing(t *testing.T) {
	ctx := context.Background()
	wrongRecord := &neo4j.Record{Values: []any{"x"}, Keys: []string{"other"}}

	for name, work := range map[string]neo4j.ManagedTransactionWork{
		"create": CreateRecipe(ctx, 1, &api.RecipeProperties{}),
		"update": UpdateRecipe(ctx, 1, &api.RecipeProperties{}),
		"likes":  CreateRecipeLikes(ctx, 1, 2, &api.LikesProperties{}),
	} {
		t.Run(name, func(t *testing.T) {
			tx := new(mock.Transaction)
			res := new(mock.Result)
			res.On("Single", ctx).Return(wrongRecord, nil)
			tx.On("Run", ctx, mmock.Anything, mmock.Anything).Return(res, nil)

			got, err := work(tx)
			require.Error(t, err)
			require.Nil(t, got)
		})
	}
}

func TestGetRecipeByIdNotFound(t *testing.T) {
	ctx := context.Background()
	tx := new(mock.Transaction)
	res := new(mock.Result)
	res.On("Single", ctx).Return(nil, &neo4j.UsageError{Message: "Result contains no more records"})
	tx.On("Run", ctx, GetRecipeByIdCypherQuery, map[string]any{"id": 2, "includeDeleted": false}).Return(res, nil)

	got, err := GetRecipeById(ctx, 2, false)(tx)
	require.ErrorIs(t, err, ErrRecipeNotFound)
	require.Nil(t, got)
}
