package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

type transaction func(ctx context.Context) neo4j.ManagedTransactionWork

// read runs work in a read transaction and responds with its result.
func (srv *server) read(c *gin.Context, work transaction) {
	srv.respond(c, work, neo4j.SessionWithContext.ExecuteRead)
}

// write runs work in a write transaction and responds with its result.
func (srv *server) write(c *gin.Context, work transaction) {
	srv.respond(c, work, neo4j.SessionWithContext.ExecuteWrite)
}

func (srv *server) respond(
	c *gin.Context, work transaction,
	execute func(
		neo4j.SessionWithContext, context.Context, neo4j.ManagedTransactionWork, ...func(*neo4j.TransactionConfig),
	) (any, error),
) {
	session := srv.createSessionWithTimeout(c.Request.Context())
	defer closeSession(c.Request.Context(), srv.logger, session, srv.dbOpTimeout)

	ctx, cancel := context.WithTimeout(c.Request.Context(), srv.dbOpTimeout)
	defer cancel()
	res, err := memgraph.RetryQuickly(ctx, work(ctx), func(work neo4j.ManagedTransactionWork) (any, error) {
		return execute(session, ctx, work)
	})

	_, requestSent := res.(memgraph.RequestSent)
	var conflict *memgraph.VersionConflictError
	var recordConflict *memgraph.RecordConflictError
	var termExists *memgraph.TermExistsError
	switch {
	case errors.As(err, &conflict):
		c.JSON(http.StatusConflict, api.LifeEventConflict{Msg: err.Error(), Current: conflict.Current})
	case errors.As(err, &recordConflict):
		c.JSON(http.StatusConflict, api.HealthRecordConflict{Msg: err.Error(), Current: recordConflict.Current})
	case errors.As(err, &termExists):
		c.JSON(http.StatusConflict, api.ConditionTermConflict{Msg: err.Error(), Term: termExists.Term})
	case err != nil:
		c.JSON(dbErrorStatus(err), errorBody(err))
	case requestSent:
		c.JSON(http.StatusAccepted, gin.H{"msg": "they have to agree first"})
	case res == nil:
		c.JSON(http.StatusOK, gin.H{"msg": "done"})
	default:
		c.JSON(http.StatusOK, res)
	}
}

// errorBody adds a code where the status alone does not tell the app what to do.
func errorBody(err error) gin.H {
	body := gin.H{"msg": err.Error()}
	if errors.Is(err, memgraph.ErrConsentRequired) {
		body["code"] = "consent_required"
	}

	return body
}

func badRequest(c *gin.Context, err error) {
	c.JSON(http.StatusBadRequest, gin.H{"msg": err.Error()})
}

func (srv *server) CreateLifeEvent(c *gin.Context, id int, params api.CreateLifeEventParams) {
	var body api.CreateLifeEventJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	if err := validateLifeEvent("", &body.Event); err != nil {
		badRequest(c, err)

		return
	}

	var invites []int
	if body.ParticipantIds != nil {
		invites = *body.ParticipantIds
	}
	if len(invites) > maxInvites {
		badRequest(c, fmt.Errorf("at most %d people can be tagged at once", maxInvites))

		return
	}

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.CreateLifeEvent(ctx, id, params.XUserID, &body.Event, invites)
	})
}

func (srv *server) SearchLifeEvents(c *gin.Context, params api.SearchLifeEventsParams) {
	var body api.SearchLifeEventsJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	if len(body.PersonIds) > maxSearchedPeople {
		badRequest(c, fmt.Errorf("at most %d people can be searched at once", maxSearchedPeople))

		return
	}

	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.SearchLifeEvents(ctx, body.PersonIds, params.XUserID)
	})
}

func (srv *server) GetLifeEventInvites(c *gin.Context, params api.GetLifeEventInvitesParams) {
	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.GetLifeEventInvites(ctx, params.XUserID)
	})
}

func (srv *server) GetLifeEvent(c *gin.Context, id string, params api.GetLifeEventParams) {
	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.GetLifeEvent(ctx, id, params.XUserID)
	})
}

func (srv *server) UpdateLifeEvent(c *gin.Context, id string, params api.UpdateLifeEventParams) {
	// Unlike the generated type, this tells a field that is cleared from one that is left out.
	var body struct {
		Version *int            `json:"version"`
		Changes json.RawMessage `json:"changes"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	if len(body.Changes) == 0 || body.Version == nil {
		badRequest(c, errors.New("changes and version are required"))

		return
	}

	changes, err := memgraph.ParseLifeEventChanges(body.Changes)
	if err != nil {
		badRequest(c, err)

		return
	}

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.UpdateLifeEvent(ctx, id, params.XUserID, *body.Version, changes, func(event *api.LifeEventInput) error {
			return validateLifeEvent(id, event)
		})
	})
}

func (srv *server) DeleteLifeEvent(c *gin.Context, id string, params api.DeleteLifeEventParams) {
	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.DeleteLifeEvent(ctx, id, params.XUserID, params.Version)
	})
}

func (srv *server) InviteToLifeEvent(c *gin.Context, id string, params api.InviteToLifeEventParams) {
	var body api.InviteToLifeEventJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	if len(body.PersonIds) == 0 || len(body.PersonIds) > maxInvites {
		badRequest(c, fmt.Errorf("between 1 and %d people can be tagged at once", maxInvites))

		return
	}

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.InviteToLifeEvent(ctx, id, params.XUserID, body.PersonIds)
	})
}

func (srv *server) AnswerLifeEventInvite(
	c *gin.Context, id string, personId int, params api.AnswerLifeEventInviteParams,
) {
	// Unlike the generated type, this tells a missing answer from a decline.
	var body struct {
		Accept *bool `json:"accept"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	if body.Accept == nil {
		badRequest(c, errors.New("accept is required"))

		return
	}

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.AnswerLifeEventInvite(ctx, id, params.XUserID, personId, *body.Accept)
	})
}

func (srv *server) RemoveLifeEventParticipant(
	c *gin.Context, id string, personId int, params api.RemoveLifeEventParticipantParams,
) {
	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.RemoveLifeEventParticipant(ctx, id, params.XUserID, personId)
	})
}
