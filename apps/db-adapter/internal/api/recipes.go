package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/api/auth"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const (
	recipeNoAccessMsg = "User does not have access to this recipe: "
	descriptionKey    = "description"
)

// getRecipeForAccess loads the recipe (and its creator) used by the permission checks.
// It writes the error response (404 when the recipe does not exist) and returns false when the recipe could not be loaded.
func (srv *server) getRecipeForAccess(
	c *gin.Context, session neo4j.SessionWithContext, id int, includeDeleted bool,
) (any, bool) {
	rctx, rCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer rCancel()
	recipe, err := session.ExecuteRead(rctx, memgraph.GetRecipeById(rctx, id, includeDeleted))
	if err != nil {
		status := http.StatusInternalServerError
		if errors.Is(err, memgraph.ErrRecipeNotFound) {
			status = http.StatusNotFound
		}
		c.JSON(status, gin.H{"msg": err.Error()})

		return nil, false
	}

	return recipe, true
}

// GetRecipeById returns a recipe to its managers and to anyone who can see the creator's profile.
func (srv *server) GetRecipeById(c *gin.Context, id int, params api.GetRecipeByIdParams) {
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	recipe, ok := srv.getRecipeForAccess(c, session, id, false)
	if !ok {
		return
	}

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldSeeRecipe(actx, session, recipe, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint(recipeNoAccessMsg, err.Error())})

		return
	}

	c.JSON(http.StatusOK, recipe.(map[string]any)["recipe"])
}

// CanManageRecipe tells whether the user can update, delete or attach media to the recipe.
func (srv *server) CanManageRecipe(c *gin.Context, id int, params api.CanManageRecipeParams) {
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	recipe, ok := srv.getRecipeForAccess(c, session, id, false)
	if !ok {
		return
	}

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldManageRecipe(actx, session, recipe, params.XUserID); err != nil {
		c.JSON(http.StatusForbidden, gin.H{"msg": fmt.Sprint(recipeNoAccessMsg, err.Error())})

		return
	}

	c.JSON(http.StatusOK, gin.H{"msg": "User can manage this recipe"})
}

func (srv *server) UpdateRecipe(c *gin.Context, id int, params api.UpdateRecipeParams) {
	var recipeProps *api.RecipeProperties
	if err := c.ShouldBindJSON(&recipeProps); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})

		return
	}

	srv.manageRecipe(c, id, params.XUserID, false, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.UpdateRecipe(ctx, id, recipeProps)
	}, nil)
}

func (srv *server) SoftDeleteRecipe(c *gin.Context, id int, params api.SoftDeleteRecipeParams) {
	srv.manageRecipe(c, id, params.XUserID, false, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.SoftDeleteRecipe(ctx, id)
	}, gin.H{descriptionKey: "Recipe soft deleted"})
}

// HardDeleteRecipe permanently deletes a recipe that was soft deleted before.
func (srv *server) HardDeleteRecipe(c *gin.Context, id int, params api.HardDeleteRecipeParams) {
	srv.manageRecipe(c, id, params.XUserID, true, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.HardDeleteRecipe(ctx, id)
	}, gin.H{descriptionKey: "Recipe hard deleted"})
}

// manageRecipe loads the recipe, checks that the user can manage it, then runs the write work.
// It responds with response, or with the result of the work when response is nil.
func (srv *server) manageRecipe(
	c *gin.Context, id, xUserID int, includeDeleted bool,
	work func(ctx context.Context) neo4j.ManagedTransactionWork, response any,
) {
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	recipe, ok := srv.getRecipeForAccess(c, session, id, includeDeleted)
	if !ok {
		return
	}

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldManageRecipe(actx, session, recipe, xUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint(recipeNoAccessMsg, err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteWrite(qctx, work(qctx))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	if response == nil {
		response = res
	}
	c.JSON(http.StatusOK, response)
}
