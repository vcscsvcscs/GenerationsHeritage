package api

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func (srv *server) GetHealthRecords(c *gin.Context, id int, params api.GetHealthRecordsParams) {
	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.GetHealthRecords(ctx, id, params.XUserID)
	})
}

func (srv *server) GetHealthAudience(c *gin.Context, id int, params api.GetHealthAudienceParams) {
	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.GetHealthAudience(ctx, id, params.XUserID)
	})
}

func (srv *server) CreateHealthRecord(c *gin.Context, id int, params api.CreateHealthRecordParams) {
	var body api.CreateHealthRecordJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	if err := validateNewHealthRecord(&body); err != nil {
		badRequest(c, err)

		return
	}

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.CreateHealthRecord(ctx, id, params.XUserID, &body)
	})
}

func (srv *server) UpdateHealthRecord(c *gin.Context, id string, params api.UpdateHealthRecordParams) {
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

	typed, changes, err := memgraph.ParseHealthRecordChanges(body.Changes)
	if err != nil {
		badRequest(c, err)

		return
	}

	if err := validateHealthRecord(
		typed.OnsetAge, typed.Date, typed.Note, typed.Certainty, typed.Visibility,
	); err != nil {
		badRequest(c, err)

		return
	}

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.UpdateHealthRecord(ctx, id, params.XUserID, *body.Version, changes)
	})
}

func (srv *server) DeleteHealthRecord(c *gin.Context, id string, params api.DeleteHealthRecordParams) {
	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.DeleteHealthRecord(ctx, id, params.XUserID, params.Version)
	})
}

func (srv *server) GetFamilyHealth(c *gin.Context, params api.GetFamilyHealthParams) {
	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.GetFamilyHealth(ctx, params.XUserID)
	})
}
