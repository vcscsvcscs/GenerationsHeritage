package api

import (
	"context"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/api/auth"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func (srv *server) DeleteRecipeRelationship(
	c *gin.Context, id int, params api.DeleteRecipeRelationshipParams,
) {
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldSeeRecipe(actx, session, id, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprintf("User does not have access to this recipe: %v", err)})

		return
	}

	if err := auth.CouldManagePersonUnknownAdmin(actx, session, params.PersonId, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprintf("User does not have access to this person: %v", err)})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	deleted, err := session.ExecuteWrite(qctx, memgraph.DeleteRecipeRelationship(qctx, params.PersonId, id))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	response := gin.H{"description": "Recipe relationship deleted"}
	if deleted != nil {
		response["deleted_recipe"] = deleted // so that its media can be deleted too
	}

	c.JSON(http.StatusOK, response)
}

func (srv *server) CreateRecipeRelationship(
	c *gin.Context, id int, params api.CreateRecipeRelationshipParams,
) {
	var body api.CreateRecipeRelationshipJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})

		return
	}

	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	personId := params.XUserID
	if body.PersonId != nil {
		personId = *body.PersonId
	}

	if err := auth.CouldSeeRecipe(actx, session, id, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprintf("User does not have access to this recipe: %v", err)})

		return
	}

	if err := auth.CouldManagePersonUnknownAdmin(actx, session, personId, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprintf("User does not have access to this person: %v", err)})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteWrite(qctx, memgraph.CreateRecipeRelationship(
		qctx, personId, id, body.Relationship,
	))
	if err != nil {
		c.JSON(dbErrorStatus(err), gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, res)
}
