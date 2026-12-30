package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/api/auth"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
	"go.uber.org/zap"
)

var errPersonRequired = errors.New("a person is required")

func (srv *server) CreatePerson(c *gin.Context, params api.CreatePersonParams) {
	var person *api.PersonProperties
	if err := c.ShouldBindJSON(&person); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})

		return
	}

	if person == nil {
		badRequest(c, errPersonRequired)

		return
	}
	person.GoogleId = nil // only signing in sets it

	session := srv.db.NewSession(c.Request.Context(), neo4j.SessionConfig{})
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	trs, err := session.BeginTransaction(c.Request.Context())
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}
	defer func() {
		if err := trs.Close(c.Request.Context()); err != nil { //nolint:govet // ignore shadowing
			srv.logger.Error("failed to close transaction", zap.Error(err))
		}
	}()

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	convertedPerson := memgraph.StructToMap(person)
	res, err := trs.Run(qctx, memgraph.CreatePersonCypherQuery, map[string]any{
		"Person": convertedPerson,
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	singleRes, err := res.Single(qctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	createdPerson, ok := singleRes.Get("person")
	if !ok {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": "Person not found in db response"})

		return
	}

	personId := createdPerson.(dbtype.Node).Id //nolint:staticcheck // this is a difference in neo4j and memgraph

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	admin, aErr := trs.Run(actx, memgraph.CreateAdminRelationshipCypherQuery, map[string]any{
		"id2": personId,
		"id1": params.XUserID,
	})
	if aErr != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"msg": aErr.Error()})

		return
	}

	// Without the user there is no admin, and the new person must not be kept.
	if _, aErr = admin.Single(actx); aErr != nil {
		c.JSON(http.StatusNotFound, gin.H{"msg": "the user does not exist"})

		return
	}

	if err := trs.Commit(c.Request.Context()); err != nil {
		srv.logger.Error("failed to commit transaction", zap.Error(err))
		c.JSON(http.StatusInternalServerError, gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, createdPerson)
}

func (srv *server) GetPersonById(c *gin.Context, id int, params api.GetPersonByIdParams) { //nolint:lll // This just does not worth abstracting anymore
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
	res, err := session.ExecuteRead(qctx, memgraph.GetPersonById(qctx, id))
	if err != nil {
		c.JSON(dbErrorStatus(err), gin.H{"msg": err.Error()})

		return
	}

	node, ok := res.(dbtype.Node)
	if !ok || auth.CouldManagePersonUnknownAdmin(qctx, session, id, params.XUserID) == nil {
		c.JSON(http.StatusOK, res)

		return
	}

	// With the invite code anyone could take the profile over.
	delete(node.Props, "invite_code")
	delete(node.Props, "google_id")

	_, err = session.ExecuteRead(qctx, memgraph.GetCloseFamilyMember(qctx, params.XUserID, id))

	switch {
	case err == nil:
		c.JSON(http.StatusOK, node)
	case errors.Is(err, memgraph.ErrNotFound):
		c.JSON(http.StatusOK, baseProfile(node))
	default:
		c.JSON(dbErrorStatus(err), gin.H{"msg": err.Error()})
	}
}

// restrictedPerson is a person of whom the viewer only gets the base profile.
type restrictedPerson struct {
	dbtype.Node
	Restricted bool
}

// baseProfile keeps only what the family tree shows too. New properties stay hidden unless listed here.
func baseProfile(node dbtype.Node) restrictedPerson {
	shown := []string{
		"first_name", "middle_name", "last_name", "born", "died", "biological_sex", "profile_picture",
	}
	props := make(map[string]any, len(shown))

	for _, key := range shown {
		if value, ok := node.Props[key]; ok {
			props[key] = value
		}
	}

	node.Props = props

	return restrictedPerson{Node: node, Restricted: true}
}

func (srv *server) SoftDeletePerson(c *gin.Context, id int, params api.SoftDeletePersonParams) { //nolint:lll // This just does not worth abstracting anymore
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldManagePersonUnknownAdmin(actx, session, id, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this person", err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	_, err := session.ExecuteWrite(qctx, memgraph.SoftDeletePerson(qctx, id, params.XUserID))
	if err != nil {
		c.JSON(dbErrorStatus(err), gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, gin.H{"description": "Person soft deleted"})
}

func (srv *server) UpdatePerson(c *gin.Context, id int, params api.UpdatePersonParams) {
	body, err := c.GetRawData()
	if err != nil {
		badRequest(c, err)

		return
	}

	var person *api.PersonProperties
	if err = json.Unmarshal(body, &person); err != nil {
		badRequest(c, err)

		return
	}

	if person == nil {
		badRequest(c, errPersonRequired)

		return
	}

	if person.GoogleId != nil {
		badRequest(c, errors.New("the login of a person cannot be changed"))

		return
	}

	// Properties explicitly set to null are removed from the person.
	remove, err := memgraph.PersonNullProperties(body)
	if err != nil {
		badRequest(c, err)

		return
	}

	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err = auth.CouldManagePersonUnknownAdmin(actx, session, id, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this person", err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteWrite(qctx, memgraph.UpdatePerson(qctx, id, person, remove))
	if err != nil {
		c.JSON(dbErrorStatus(err), gin.H{"msg": err.Error()})

		return
	}

	c.JSON(http.StatusOK, res)
}

func (srv *server) HardDeletePerson(c *gin.Context, id int, params api.HardDeletePersonParams) { //nolint:lll // This just does not worth abstracting anymore
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	actx, acancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer acancel()
	if err := auth.CouldManagePersonUnknownAdmin(actx, session, id, params.XUserID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"msg": fmt.Sprint("User does not have access to this person", err.Error())})

		return
	}

	qctx, qCancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer qCancel()
	res, err := session.ExecuteWrite(qctx, memgraph.HardDeletePerson(qctx, id, params.XUserID))
	if err != nil {
		c.JSON(dbErrorStatus(err), gin.H{"msg": err.Error()})

		return
	}

	// So that their media can be deleted too.
	response := gin.H{"description": "Person hard deleted"}
	if deleted, ok := res.(*memgraph.HardDeleted); ok {
		response["deleted_life_events"] = deleted.Events
		response["deleted_recipes"] = deleted.Recipes
	}

	c.JSON(http.StatusOK, response)
}
