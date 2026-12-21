package auth

import (
	"context"
	"fmt"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
)

// recipeAccess holds what the permission checks need to know about a recipe.
type recipeAccess struct {
	allowedAdmins map[int64]struct{}
	creatorId     int
	hasCreator    bool
}

// parseRecipeAccess reads the result of memgraph.GetRecipeById.
func parseRecipeAccess(res any) (*recipeAccess, error) {
	resMap, ok := res.(map[string]any)
	if !ok {
		return nil, fmt.Errorf("could not convert result to map[string]any")
	}

	node, ok := resMap["recipe"].(dbtype.Node)
	if !ok {
		return nil, fmt.Errorf("recipe is not a node")
	}

	access := &recipeAccess{allowedAdmins: map[int64]struct{}{}}
	if creator, ok := resMap["creator_id"].(int64); ok {
		access.creatorId = int(creator)
		access.hasCreator = true
	}

	allowed, _ := node.Props["allow_admin_access"].([]any)
	for _, entry := range allowed {
		entryMap, ok := entry.(map[string]any)
		if !ok {
			continue
		}
		if id, ok := entryMap["id"].(int64); ok {
			access.allowedAdmins[id] = struct{}{}
		}
	}

	return access, nil
}

// CouldManageRecipe checks if the user can update or delete a recipe.
// recipe is the result of memgraph.GetRecipeById. The user can manage the recipe if they are the creator,
// are listed in the recipe's allow_admin_access, or are an admin of the creator.
func CouldManageRecipe(ctx context.Context, session neo4j.SessionWithContext, recipe any, xUserID int) error {
	access, err := parseRecipeAccess(recipe)
	if err != nil {
		return err
	}

	if _, ok := access.allowedAdmins[int64(xUserID)]; ok {
		return nil
	}

	if !access.hasCreator {
		return fmt.Errorf("user %d does not have permission to manage this recipe", xUserID)
	}

	return CouldManagePersonUnknownAdmin(ctx, session, access.creatorId, xUserID)
}

// CouldSeeRecipe checks if the user can read a recipe. recipe is the result of memgraph.GetRecipeById.
// Anyone who can manage the recipe, or who can see the creator's profile, can see the recipe.
func CouldSeeRecipe(ctx context.Context, session neo4j.SessionWithContext, recipe any, xUserID int) error {
	if CouldManageRecipe(ctx, session, recipe, xUserID) == nil {
		return nil
	}

	access, err := parseRecipeAccess(recipe)
	if err != nil {
		return err
	}

	if !access.hasCreator {
		return fmt.Errorf("user %d does not have permission to see this recipe", xUserID)
	}

	return CouldSeePersonsProfile(ctx, session, access.creatorId, xUserID)
}
