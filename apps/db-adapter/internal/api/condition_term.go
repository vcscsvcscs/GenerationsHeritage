package api

import (
	"context"
	"errors"
	"fmt"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// writeNewName is write for adding a name. When someone else stored the same name at the same time,
// it runs again, to answer with the term that has the name now.
func (srv *server) writeNewName(c *gin.Context, work transaction) {
	srv.respond(c, work, func(
		session neo4j.SessionWithContext, ctx context.Context, run neo4j.ManagedTransactionWork,
		configurers ...func(*neo4j.TransactionConfig),
	) (any, error) {
		res, err := session.ExecuteWrite(ctx, run, configurers...)
		if memgraph.IsUniqueViolation(err) {
			return session.ExecuteWrite(ctx, run, configurers...)
		}

		return res, err
	})
}

func (srv *server) CreateConditionTerm(c *gin.Context, params api.CreateConditionTermParams) {
	var body api.CreateConditionTermJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	err := validateCategory(body.Category)
	if err == nil {
		err = validateName(&body.Name, body.Language)
	}
	if err != nil {
		badRequest(c, err)

		return
	}

	srv.writeNewName(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.CreateConditionTerm(ctx, params.XUserID, &body)
	})
}

func (srv *server) AddConditionName(c *gin.Context, id string, params api.AddConditionNameParams) {
	var body api.AddConditionNameJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	if err := validateName(&body.Name, body.Language); err != nil {
		badRequest(c, err)

		return
	}

	srv.writeNewName(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.AddConditionName(ctx, params.XUserID, id, &body)
	})
}

func (srv *server) SearchConditionTerms(c *gin.Context, params api.SearchConditionTermsParams) {
	var body api.SearchConditionTermsJSONRequestBody
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	length := utf8.RuneCountInString(memgraph.NormalizeName(body.Q))
	if length < minNameLength || length > maxNameLength {
		badRequest(c, fmt.Errorf("search for %d to %d characters", minNameLength, maxNameLength))

		return
	}

	var category api.ConditionCategory
	if body.Category != nil {
		category = *body.Category
		if err := validateCategory(category); err != nil {
			badRequest(c, errors.New("unknown category"))

			return
		}
	}

	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.SearchConditionTerms(ctx, params.XUserID, body.Q, category)
	})
}
