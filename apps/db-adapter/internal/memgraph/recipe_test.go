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

// recipeCase describes one memgraph function taking a transaction and its expected behaviour.
type recipeCase struct {
	work     func(ctx context.Context) neo4j.ManagedTransactionWork
	query    string
	params   map[string]any
	name     string
	record   *neo4j.Record
	expected any
	single   bool
}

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
	likes := &api.LikesProperties{Favourite: api.BoolPtr(true)}
	recipeRecord := &neo4j.Record{Values: []any{"node"}, Keys: []string{"recipe"}}
	mapRecord := &neo4j.Record{Values: []any{"node", int64(1)}, Keys: []string{"recipe", "creator_id"}}
	likesRecord := &neo4j.Record{Values: []any{"rel"}, Keys: []string{"relationship"}}

	runRecipeCases(t, []recipeCase{
		{
			name:     "CreateRecipe",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return CreateRecipe(ctx, 1, props) },
			query:    CreateRecipeCypherQuery,
			params:   map[string]any{"id": 1, "Recipe": propsMap},
			single:   true,
			record:   recipeRecord,
			expected: "node",
		},
		{
			name:     "GetRecipeById",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return GetRecipeById(ctx, 2, true) },
			query:    GetRecipeByIdCypherQuery,
			params:   map[string]any{"id": 2, "includeDeleted": true},
			single:   true,
			record:   mapRecord,
			expected: map[string]any{"recipe": "node", "creator_id": int64(1)},
		},
		{
			name:     "GetRecipesByPersonId",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return GetRecipesByPersonId(ctx, 1) },
			query:    GetRecipesByPersonIdCypherQuery,
			params:   map[string]any{"id": 1},
			single:   true,
			record:   recipeRecord,
			expected: map[string]any{"recipe": "node"},
		},
		{
			name:     "UpdateRecipe",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return UpdateRecipe(ctx, 2, props) },
			query:    UpdateRecipeCypherQuery,
			params:   map[string]any{"id": 2, "props": propsMap},
			single:   true,
			record:   recipeRecord,
			expected: "node",
		},
		{
			name:     "SoftDeleteRecipe",
			work:     func(ctx context.Context) neo4j.ManagedTransactionWork { return SoftDeleteRecipe(ctx, 2) },
			query:    SoftDeleteRecipeCypherQuery,
			params:   map[string]any{"id": 2},
			single:   true,
			record:   recipeRecord,
			expected: map[string]any{"recipe": "node"},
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
				"id1": 1, "id2": 2, "relationship": map[string]any{"favourite": true},
			},
			single:   true,
			record:   likesRecord,
			expected: "rel",
		},
		{
			name:   "DeleteRecipeLikes",
			work:   func(ctx context.Context) neo4j.ManagedTransactionWork { return DeleteRecipeLikes(ctx, 1, 2) },
			query:  DeleteRecipeLikesCypherQuery,
			params: map[string]any{"id1": 1, "id2": 2},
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
