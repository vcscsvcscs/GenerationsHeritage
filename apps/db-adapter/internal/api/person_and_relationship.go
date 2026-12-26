package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func (srv *server) CreatePersonAndRelationship(
	c *gin.Context, id int, params api.CreatePersonAndRelationshipParams,
) {
	var requestBody api.CreatePersonAndRelationshipJSONBody
	if err := c.ShouldBindJSON(&requestBody); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})

		return
	}

	if requestBody.Type == nil {
		badRequest(c, errors.New("type is required"))

		return
	}

	switch *requestBody.Type {
	case api.CreatePersonAndRelationshipJSONBodyTypeChild, api.CreatePersonAndRelationshipJSONBodyTypeParent,
		api.CreatePersonAndRelationshipJSONBodyTypeSibling, api.CreatePersonAndRelationshipJSONBodyTypeSpouse:
	default:
		badRequest(c, errors.New("invalid relationship type"))

		return
	}

	parentChild := *requestBody.Type == api.CreatePersonAndRelationshipJSONBodyTypeChild ||
		*requestBody.Type == api.CreatePersonAndRelationshipJSONBodyTypeParent
	if err := validateLineage(requestBody.Relationship.Lineage, parentChild); err != nil {
		badRequest(c, err)

		return
	}
	requestBody.Relationship.Restricted = nil
	// The user manages both: one of them was checked, the other is created here.
	requestBody.Relationship.Verified = api.BoolPtr(true)

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.CreatePersonAndRelationship(ctx, id, params.XUserID, &requestBody)
	})
}
