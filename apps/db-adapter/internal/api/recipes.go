package api

import (
	"context"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/api/auth"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// getRecipeForAccess loads the recipe (and its creator) used by the permission checks.
// It writes the error response and returns false when the recipe could not be loaded.
func (srv *server) getRecipeForAccess(
	c *gin.Context, session neo4j.SessionWithContext, id int, includeDeleted bool,
) (any, bool) {
	rctx, rCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer rCancel()
	recipe, err := session.ExecuteRead(rctx, memgraph.GetRecipeById(rctx, id, includeDeleted))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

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
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this recipe: ", err.Error())})

		return
	}

	c.JSON(http.StatusOK, recipe.(map[string]any)["recipe"])
}

func (srv *server) UpdateRecipe(c *gin.Context, id int, params api.UpdateRecipeParams) {
	var recipeProps *api.RecipeProperties
	if err := c.ShouldBindJSON(&recipeProps); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})

		return
	}

	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	recipe, ok := srv.getRecipeForAccess(c, session, id, false)
	if !ok {
		return
	}

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldManageRecipe(actx, session, recipe, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this recipe: ", err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteWrite(qctx, memgraph.UpdateRecipe(qctx, id, recipeProps))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, res)
}

func (srv *server) SoftDeleteRecipe(c *gin.Context, id int, params api.SoftDeleteRecipeParams) { //nolint:dupl // This just does not worth abstracting anymore
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	recipe, ok := srv.getRecipeForAccess(c, session, id, false)
	if !ok {
		return
	}

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldManageRecipe(actx, session, recipe, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this recipe: ", err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	if _, err := session.ExecuteWrite(qctx, memgraph.SoftDeleteRecipe(qctx, id)); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, gin.H{"description": "Recipe soft deleted"})
}

// HardDeleteRecipe permanently deletes a recipe that was soft deleted before.
func (srv *server) HardDeleteRecipe(c *gin.Context, id int, params api.HardDeleteRecipeParams) { //nolint:dupl // This just does not worth abstracting anymore
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	recipe, ok := srv.getRecipeForAccess(c, session, id, true)
	if !ok {
		return
	}

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldManageRecipe(actx, session, recipe, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this recipe: ", err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	if _, err := session.ExecuteWrite(qctx, memgraph.HardDeleteRecipe(qctx, id)); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, gin.H{"description": "Recipe hard deleted"})
}
