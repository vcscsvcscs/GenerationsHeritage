package api

import (
	"context"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func (srv *server) GetFamilyTreeById(c *gin.Context, params api.GetFamilyTreeByIdParams) {
	srv.getFamilyTree(c, params.XUserID, memgraph.GetFamilyTreeById)
}

func (srv *server) GetFamilyTreeWithSpousesById(c *gin.Context, params api.GetFamilyTreeWithSpousesByIdParams) {
	srv.getFamilyTree(c, params.XUserID, memgraph.GetFamilyTreeWithSpousesById)
}

func (srv *server) getFamilyTree(
	c *gin.Context, userId int, query func(ctx context.Context, userId int) neo4j.ManagedTransactionWork,
) {
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteRead(qctx, query(qctx, userId))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	results := FamilyTree{
		People:        []any{},
		Relationships: []any{},
	}
	if err = FlattenFamilyTree(res, &results); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	_, err = session.ExecuteRead(qctx, memgraph.HideTreeDetails(qctx, userId, results.Relationships))
	if err != nil {
		c.JSON(dbErrorStatus(err), gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, results)
}
