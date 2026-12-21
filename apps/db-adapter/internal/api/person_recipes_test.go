package api

import (
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	memgraphMock "github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func TestGetRecipesByPersonId(t *testing.T) {
	t.Run("Successful case", func(t *testing.T) {
		srv, _ := newRecipeTestServer(map[string]any{"recipes": []any{}, "recipeRelations": []any{}}, true)
		c, w := newTestContext(t, http.MethodGet, "/person/1/recipes", "")

		srv.GetRecipesByPersonId(c, 1, api.GetRecipesByPersonIdParams{XUserID: 1})

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "recipeRelations")
	})

	t.Run("Unauthorized case", func(t *testing.T) {
		srv, _ := newRecipeTestServer(nil, false)
		c, w := newTestContext(t, http.MethodGet, "/person/1/recipes", "")

		srv.GetRecipesByPersonId(c, 1, api.GetRecipesByPersonIdParams{XUserID: 2})

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("Read error", func(t *testing.T) {
		mockSession := new(memgraphMock.SessionWithContext)
		mockDriver := new(memgraphMock.DriverWithContext)
		mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)
		// the person manages themselves, so only the recipes query reads from the db
		mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(nil, errors.New("read error"))
		mockSession.On("Close", mock.Anything).Return(nil)
		srv := &server{db: mockDriver, dbOpTimeout: 5 * time.Second}
		c, w := newTestContext(t, http.MethodGet, "/person/1/recipes", "")

		srv.GetRecipesByPersonId(c, 1, api.GetRecipesByPersonIdParams{XUserID: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
		assert.Contains(t, w.Body.String(), "read error")
	})
}

func TestCreateRecipe(t *testing.T) {
	t.Run("Successful case", func(t *testing.T) {
		srv, session := newRecipeTestServer(nil, false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(dbtype.Node{ElementId: "3"}, nil)
		c, w := newTestContext(t, http.MethodPost, "/person/1/recipes", `{"name": "Goulash"}`)

		srv.CreateRecipe(c, 1, api.CreateRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusCreated, w.Code)
		assert.Contains(t, w.Body.String(), "Id")
	})

	t.Run("Bad request", func(t *testing.T) {
		srv := &server{}
		c, w := newTestContext(t, http.MethodPost, "/person/1/recipes", "")

		srv.CreateRecipe(c, 1, api.CreateRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusBadRequest, w.Code)
	})

	t.Run("Unauthorized case", func(t *testing.T) {
		srv, _ := newRecipeTestServer(nil, false)
		c, w := newTestContext(t, http.MethodPost, "/person/1/recipes", `{"name": "Goulash"}`)

		srv.CreateRecipe(c, 1, api.CreateRecipeParams{XUserID: 2})

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("Write error", func(t *testing.T) {
		srv, session := newRecipeTestServer(nil, false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, errors.New("write error"))
		c, w := newTestContext(t, http.MethodPost, "/person/1/recipes", `{"name": "Goulash"}`)

		srv.CreateRecipe(c, 1, api.CreateRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
	})
}
