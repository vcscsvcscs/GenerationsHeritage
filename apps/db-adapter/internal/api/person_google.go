package api

import (
	"context"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func (srv *server) GetPersonByGoogleId(c *gin.Context, googleId string) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer cancel()
	session := srv.db.NewSession(ctx, neo4j.SessionConfig{})
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteRead(qctx, memgraph.GetPersonByGoogleId(qctx, googleId))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})
		return
	}

	c.JSON(http.StatusOK, res.(map[string]any)["person"])
}

func (srv *server) CreatePersonByGoogleIdAndInviteCode(c *gin.Context, googleId string) {
	var person struct {
		Props      *api.PersonProperties `json:"person"`
		InviteCode string                `json:"invite_code"`
	}
	if err := c.ShouldBindJSON(&person); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})

		return
	}

	emptyString := ""
	person.Props.InviteCode = &emptyString
	person.Props.GoogleId = &googleId

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		claim := memgraph.UpdatePersonByInviteCode(ctx, person.InviteCode, person.Props)

		return func(tx neo4j.ManagedTransaction) (any, error) {
			res, err := claim(tx)
			if err != nil {
				return nil, err
			}

			return res.(map[string]any)["person"], nil
		}
	})
}

func (srv *server) CreatePersonByGoogleId(c *gin.Context, googleId string) {
	var person *api.PersonProperties
	if err := c.ShouldBindJSON(&person); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})

		return
	}
	person.GoogleId = &googleId // just making sure :)

	ctx, cancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer cancel()
	session := srv.db.NewSession(ctx, neo4j.SessionConfig{})
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteWrite(qctx, memgraph.CreatePerson(qctx, person))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, res.(map[string]any)["person"])
}
