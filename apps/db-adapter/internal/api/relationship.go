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

func (srv *server) CreateRelationship(c *gin.Context, params api.CreateRelationshipParams) {
	var body api.CreateRelationshipJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	if body.Id1 == nil || body.Id2 == nil || body.Type == nil || body.Relationship == nil || *body.Id1 == *body.Id2 {
		badRequest(c, errors.New("two different people, a type and a relationship are required"))

		return
	}

	switch *body.Type {
	case api.RelationshipTypeChild, api.RelationshipTypeParent, api.RelationshipTypeSibling, api.RelationshipTypeSpouse:
	default:
		badRequest(c, errors.New("invalid relationship type"))

		return
	}

	parentChild := *body.Type == api.RelationshipTypeChild || *body.Type == api.RelationshipTypeParent
	if err := validateLineage(body.Relationship.Lineage, parentChild); err != nil {
		badRequest(c, err)

		return
	}
	body.Relationship.Restricted = nil

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.AddRelationship(ctx, params.XUserID, &memgraph.NewRelationship{
			Id1: *body.Id1, Id2: *body.Id2, Type: *body.Type, Props: *body.Relationship,
		})
	})
}

func (srv *server) GetRelationshipRequests(c *gin.Context, params api.GetRelationshipRequestsParams) {
	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.GetRelationshipRequests(ctx, params.XUserID)
	})
}

func (srv *server) AcceptRelationshipRequest(c *gin.Context, id string, params api.AcceptRelationshipRequestParams) {
	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.AcceptRelationshipRequest(ctx, id, params.XUserID)
	})
}

func (srv *server) DeleteRelationshipRequest(c *gin.Context, id string, params api.DeleteRelationshipRequestParams) {
	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.DeleteRelationshipRequest(ctx, id, params.XUserID)
	})
}

func (srv *server) UpdateRelationship(c *gin.Context, id1, id2 int, params api.UpdateRelationshipParams) {
	var relationship *api.UpdateRelationshipJSONBody
	if err := c.ShouldBindJSON(&relationship); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})

		return
	}

	if relationship == nil || relationship.Relationship == nil {
		badRequest(c, errors.New("relationship is required"))

		return
	}
	relationship.Relationship.Verified = nil // it means that both sides agreed, which nobody can decide alone
	relationship.Relationship.Restricted = nil
	// Whether these are parent and child is only known from the stored relationship.
	if err := validateLineage(relationship.Relationship.Lineage, true); err != nil {
		badRequest(c, err)

		return
	}

	session := srv.db.NewSession(c.Request.Context(), neo4j.SessionConfig{})
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, aCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer aCancel()

	if err := auth.CouldManagePersonUnknownAdmin(actx, session, id1, params.XUserID); err != nil {
		if err := auth.CouldManagePersonUnknownAdmin(actx, session, id2, params.XUserID); err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this person", err.Error())})

			return
		}
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteWrite(qctx, memgraph.UpdateRelationshipAs(
		qctx, params.XUserID, id1, id2, *relationship.Relationship,
	))
	if err != nil {
		c.JSON(dbErrorStatus(err), gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, res)
}

func (srv *server) GetRelationship(c *gin.Context, id1, id2 int, params api.GetRelationshipParams) {
	session := srv.db.NewSession(c.Request.Context(), neo4j.SessionConfig{})
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, aCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer aCancel()

	if err := auth.CouldSeePersonsProfile(actx, session, id1, params.XUserID); err != nil {
		if err := auth.CouldSeePersonsProfile(actx, session, id2, params.XUserID); err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this person", err.Error())})

			return
		}
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()

	res, err := session.ExecuteRead(qctx, memgraph.GetRelationship(qctx, id1, id2))
	if err == nil {
		res, err = session.ExecuteRead(qctx, memgraph.HideRelationshipDetails(qctx, params.XUserID, res))
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, res)
}

func (srv *server) DeleteRelationship(c *gin.Context, id1, id2 int, params api.DeleteRelationshipParams) {
	session := srv.db.NewSession(c.Request.Context(), neo4j.SessionConfig{})
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, aCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer aCancel()

	if err := auth.CouldManagePersonUnknownAdmin(actx, session, id1, params.XUserID); err != nil {
		if err := auth.CouldManagePersonUnknownAdmin(actx, session, id2, params.XUserID); err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this person", err.Error())})

			return
		}
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()

	_, err := session.ExecuteWrite(qctx, memgraph.DeleteRelationship(qctx, id1, id2))
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, gin.H{"msg": "relationship deleted"})
}
