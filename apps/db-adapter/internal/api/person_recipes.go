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

// GetRecipesByPersonId returns the recipes a person created or likes, together with those relationships.
func (srv *server) GetRecipesByPersonId( //nolint:dupl // Same shape as the other read handlers
	c *gin.Context, id int, params api.GetRecipesByPersonIdParams,
) {
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldSeePersonsProfile(actx, session, id, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this person", err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteRead(qctx, memgraph.GetRecipesByPersonId(qctx, id))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, res)
}

// CreateRecipe creates a recipe whose creator is the person in the path.
func (srv *server) CreateRecipe(c *gin.Context, id int, params api.CreateRecipeParams) {
	writeAsPersonManager(srv, c, id, params.XUserID, http.StatusCreated,
		func(ctx context.Context, recipe *api.RecipeProperties) neo4j.ManagedTransactionWork {
			return memgraph.CreateRecipe(ctx, id, recipe)
		})
}
