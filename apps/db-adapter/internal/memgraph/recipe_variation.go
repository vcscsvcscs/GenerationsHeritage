package memgraph

import (
	"context"
	"fmt"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func CreateRecipeVariation(
	ctx context.Context,
	originalRecipeId, creatorId int,
	recipeProps *api.RecipeProperties,
	variationNotes string,
	likesProps *api.LikesProperties,
) neo4j.ManagedTransactionWork {
	convertedRecipe := StructToMap(recipeProps)
	variationProperties := map[string]any{
		"notes":      variationNotes,
		"created_at": time.Now().Unix(),
	}

	convertedLikes := map[string]any{}
	if likesProps != nil {
		convertedLikes = StructToMap(likesProps)
	}

	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, CreateRecipeVariationCypherQuery, map[string]any{
			"originalRecipeId":    originalRecipeId,
			"creatorId":           creatorId,
			"RecipeProperties":    convertedRecipe,
			"VariationProperties": variationProperties,
			"LikesProperties":     convertedLikes,
		})
		if err != nil {
			return nil, err
		}

		record, err := singleOrNotFound(ctx, result)
		if err != nil {
			return nil, err
		}

		return record.AsMap(), nil
	}
}

// GetRecipeVariations retrieves the variations of a recipe that userId could see themselves
// (see CouldSeeRecipe), with their creators reduced to id, first_name and last_name.
func GetRecipeVariations(ctx context.Context, recipeId, userId int) neo4j.ManagedTransactionWork {
	query := fmt.Sprintf(GetRecipeVariationsCypherQueryTemplate, MaxCookbookDistance)

	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, query, map[string]any{
			"recipeId": recipeId,
			"userId":   userId,
		})
		if err != nil {
			return nil, err
		}

		records, err := result.Collect(ctx)
		if err != nil {
			return nil, err
		}

		variations := make([]map[string]any, 0, len(records))
		for _, record := range records {
			variations = append(variations, record.AsMap())
		}

		return map[string]any{
			"variations": variations,
		}, nil
	}
}

// CouldSeeRecipe checks whether a user may view a recipe: it must be liked or created by the user,
// by a family member within MaxCookbookDistance hops, or by a person the user is admin of.
// This keeps every recipe listed in the family cookbook viewable.
func CouldSeeRecipe(ctx context.Context, recipeId, userId int) neo4j.ManagedTransactionWork {
	query := fmt.Sprintf(CouldSeeRecipeCypherQueryTemplate, MaxCookbookDistance)

	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, query, map[string]any{
			"recipeId": recipeId,
			"userId":   userId,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, fmt.Errorf("user %d does not have permission to see recipe %d", userId, recipeId)
		}

		return record.AsMap(), nil
	}
}
