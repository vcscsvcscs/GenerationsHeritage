package memgraph

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// Parameter names shared by the recipe cypher queries.
const (
	paramProps = "props"
	paramId1   = "id1"
	paramId2   = "id2"
)

// ErrRecipeNotFound is returned by GetRecipeById when no (non deleted) recipe has the given id.
var ErrRecipeNotFound = errors.New("recipe not found")

// CreateRecipe creates a recipe and a Created relationship from the creator person to it.
func CreateRecipe(ctx context.Context, creatorId int, recipe *api.RecipeProperties) neo4j.ManagedTransactionWork {
	convertedRecipe := StructToMap(recipe)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, CreateRecipeCypherQuery, map[string]any{
			"id":     creatorId,
			"Recipe": convertedRecipe,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		return recipeFromRecord(record)
	}
}

// GetRecipeById returns a map with the recipe node under "recipe" and the id of its creator under "creator_id".
// Soft deleted recipes are only found when includeDeleted is true.
func GetRecipeById(ctx context.Context, id int, includeDeleted bool) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, GetRecipeByIdCypherQuery, map[string]any{
			"id":             id,
			"includeDeleted": includeDeleted,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			var usageErr *neo4j.UsageError
			if errors.As(err, &usageErr) && strings.Contains(usageErr.Message, "no more records") {
				return nil, ErrRecipeNotFound
			}

			return nil, err
		}

		return record.AsMap(), nil
	}
}

func GetRecipesByPersonId(ctx context.Context, personId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, GetRecipesByPersonIdCypherQuery, map[string]any{
			"id": personId,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		return record.AsMap(), nil
	}
}

func UpdateRecipe(ctx context.Context, id int, recipe *api.RecipeProperties) neo4j.ManagedTransactionWork {
	convertedRecipe := StructToMap(recipe)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, UpdateRecipeCypherQuery, map[string]any{
			"id":       id,
			paramProps: convertedRecipe,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		return recipeFromRecord(record)
	}
}

func SoftDeleteRecipe(ctx context.Context, id int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, SoftDeleteRecipeCypherQuery, map[string]any{
			"id": id,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		return record.AsMap(), nil
	}
}

func HardDeleteRecipe(ctx context.Context, id int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, HardDeleteRecipeCypherQuery, map[string]any{
			"id": id,
		})
		if err != nil {
			return nil, err
		}

		if result.Peek(ctx) {
			return nil, fmt.Errorf("record was returned when it wasn't supposed to happen")
		}

		return nil, nil
	}
}

// CreateRecipeLikes creates (or updates) the Likes relationship from a person to a recipe.
func CreateRecipeLikes(
	ctx context.Context, personId, recipeId int, relationship *api.LikesProperties,
) neo4j.ManagedTransactionWork {
	convertedRelationship := StructToMap(relationship)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, CreateRecipeLikesCypherQuery, map[string]any{
			paramId1:       personId,
			paramId2:       recipeId,
			"relationship": convertedRelationship,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		relationshipValue, ok := record.Get("relationship")
		if !ok {
			return nil, fmt.Errorf("relationship not found")
		}

		return relationshipValue, nil
	}
}

func DeleteRecipeLikes(ctx context.Context, personId, recipeId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, DeleteRecipeLikesCypherQuery, map[string]any{
			paramId1: personId,
			paramId2: recipeId,
		})
		if err != nil {
			return nil, err
		}

		if result.Peek(ctx) {
			return nil, fmt.Errorf("there was a returned value, when deleting recipe likes but there should be none")
		}

		return nil, nil
	}
}

func recipeFromRecord(record *neo4j.Record) (any, error) {
	recipe, ok := record.Get("recipe")
	if !ok {
		return nil, fmt.Errorf("recipe not found")
	}

	return recipe, nil
}
