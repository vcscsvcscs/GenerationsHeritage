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

// CreateRecipeRelationship creates a Likes relationship from the person in the body to the recipe in the path.
// The user must be able to manage the person and to see the recipe.
func (srv *server) CreateRecipeRelationship(c *gin.Context, id int, params api.CreateRecipeRelationshipParams) {
	var body api.CreateRecipeRelationshipJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})

		return
	}

	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldManagePersonUnknownAdmin(actx, session, body.Id, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this person", err.Error())})

		return
	}

	recipe, ok := srv.getRecipeForAccess(c, session, id, false)
	if !ok {
		return
	}

	if err := auth.CouldSeeRecipe(actx, session, recipe, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this recipe: ", err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteWrite(qctx, memgraph.CreateRecipeLikes(qctx, body.Id, id, &body.Relationship))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, res)
}

// DeleteRecipeRelationship deletes the Likes relationship between personId and the recipe in the path.
// The user must be the person or an admin of the person.
func (srv *server) DeleteRecipeRelationship(c *gin.Context, id int, params api.DeleteRecipeRelationshipParams) {
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldManagePersonUnknownAdmin(actx, session, params.PersonId, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this person", err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	if _, err := session.ExecuteWrite(qctx, memgraph.DeleteRecipeLikes(qctx, params.PersonId, id)); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, gin.H{descriptionKey: "Relationship with recipe deleted"})
}
