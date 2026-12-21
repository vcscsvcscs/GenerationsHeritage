package api

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	memgraphMock "github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func recipeLookupResult(creator any, allowedAdmin int64) map[string]any {
	props := map[string]any{"name": "Goulash"}
	if allowedAdmin != 0 {
		props["allow_admin_access"] = []any{map[string]any{"id": allowedAdmin, "name": "Friend"}}
	}

	return map[string]any{"recipe": dbtype.Node{ElementId: "3", Props: props}, "creator_id": creator}
}

// newRecipeTestServer returns a server whose first ExecuteRead returns the recipe lookup result and whose
// following ExecuteRead calls (permission checks against the db) fail, unless authorized is true.
// When lookupErr is given, every ExecuteRead fails with it.
func newRecipeTestServer(lookup any, authorized bool, lookupErr ...error) (*server, *memgraphMock.SessionWithContext) {
	mockSession := new(memgraphMock.SessionWithContext)
	mockDriver := new(memgraphMock.DriverWithContext)
	mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)
	switch {
	case len(lookupErr) > 0:
		mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(nil, lookupErr[0])
	case authorized:
		mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(lookup, nil)
	case lookup == nil:
		mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(nil, errors.New("unauthorized"))
	default:
		mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(lookup, nil).Once()
		mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(nil, errors.New("unauthorized"))
	}
	mockSession.On("Close", mock.Anything).Return(nil)

	return &server{db: mockDriver, dbOpTimeout: 5 * time.Second}, mockSession
}

func newTestContext(t *testing.T, method, path, body string) (*gin.Context, *httptest.ResponseRecorder) {
	t.Helper()
	gin.SetMode(gin.TestMode)

	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	var reader io.Reader = http.NoBody
	if body != "" {
		reader = strings.NewReader(body)
	}
	c.Request = httptest.NewRequestWithContext(t.Context(), method, path, reader)

	return c, w
}

func TestGetRecipeById(t *testing.T) {
	t.Run("Creator can see the recipe", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		c, w := newTestContext(t, http.MethodGet, "/recipe/3", "")

		srv.GetRecipeById(c, 3, api.GetRecipeByIdParams{XUserID: 1})

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "Goulash")
	})

	t.Run("Someone who sees the creator's profile can see the recipe", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(int64(1), 0), true)
		c, w := newTestContext(t, http.MethodGet, "/recipe/3", "")

		srv.GetRecipeById(c, 3, api.GetRecipeByIdParams{XUserID: 2})

		assert.Equal(t, http.StatusOK, w.Code)
	})

	t.Run("Unauthorized case", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		c, w := newTestContext(t, http.MethodGet, "/recipe/3", "")

		srv.GetRecipeById(c, 3, api.GetRecipeByIdParams{XUserID: 2})

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("Recipe not found", func(t *testing.T) {
		srv, _ := newRecipeTestServer(nil, false, memgraph.ErrRecipeNotFound)
		c, w := newTestContext(t, http.MethodGet, "/recipe/3", "")

		srv.GetRecipeById(c, 3, api.GetRecipeByIdParams{XUserID: 1})

		assert.Equal(t, http.StatusNotFound, w.Code)
	})

	t.Run("Database error", func(t *testing.T) {
		srv, _ := newRecipeTestServer(nil, false, errors.New("db down"))
		c, w := newTestContext(t, http.MethodGet, "/recipe/3", "")

		srv.GetRecipeById(c, 3, api.GetRecipeByIdParams{XUserID: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
	})
}

func TestCanManageRecipe(t *testing.T) {
	t.Run("Creator can manage", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		c, w := newTestContext(t, http.MethodGet, "/recipe/3/manage", "")

		srv.CanManageRecipe(c, 3, api.CanManageRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "msg")
	})

	t.Run("User listed in allow_admin_access can manage", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(int64(1), 7), false)
		c, w := newTestContext(t, http.MethodGet, "/recipe/3/manage", "")

		srv.CanManageRecipe(c, 3, api.CanManageRecipeParams{XUserID: 7})

		assert.Equal(t, http.StatusOK, w.Code)
	})

	t.Run("Stranger is forbidden", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		c, w := newTestContext(t, http.MethodGet, "/recipe/3/manage", "")

		srv.CanManageRecipe(c, 3, api.CanManageRecipeParams{XUserID: 2})

		assert.Equal(t, http.StatusForbidden, w.Code)
	})

	t.Run("Recipe not found", func(t *testing.T) {
		srv, _ := newRecipeTestServer(nil, false, memgraph.ErrRecipeNotFound)
		c, w := newTestContext(t, http.MethodGet, "/recipe/3/manage", "")

		srv.CanManageRecipe(c, 3, api.CanManageRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusNotFound, w.Code)
	})

	t.Run("Database error", func(t *testing.T) {
		srv, _ := newRecipeTestServer(nil, false, errors.New("db down"))
		c, w := newTestContext(t, http.MethodGet, "/recipe/3/manage", "")

		srv.CanManageRecipe(c, 3, api.CanManageRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
	})
}

func TestUpdateRecipe(t *testing.T) {
	t.Run("Creator can update", func(t *testing.T) {
		srv, session := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(dbtype.Node{ElementId: "3"}, nil)
		c, w := newTestContext(t, http.MethodPatch, "/recipe/3", `{"name": "Soup"}`)

		srv.UpdateRecipe(c, 3, api.UpdateRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "Id")
	})

	t.Run("User listed in allow_admin_access can update", func(t *testing.T) {
		srv, session := newRecipeTestServer(recipeLookupResult(int64(1), 7), false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(dbtype.Node{ElementId: "3"}, nil)
		c, w := newTestContext(t, http.MethodPatch, "/recipe/3", `{"name": "Soup"}`)

		srv.UpdateRecipe(c, 3, api.UpdateRecipeParams{XUserID: 7})

		assert.Equal(t, http.StatusOK, w.Code)
	})

	t.Run("Bad request", func(t *testing.T) {
		srv := &server{}
		c, w := newTestContext(t, http.MethodPatch, "/recipe/3", "")

		srv.UpdateRecipe(c, 3, api.UpdateRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusBadRequest, w.Code)
	})

	t.Run("Unauthorized case", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		c, w := newTestContext(t, http.MethodPatch, "/recipe/3", `{"name": "Soup"}`)

		srv.UpdateRecipe(c, 3, api.UpdateRecipeParams{XUserID: 2})

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("Write error", func(t *testing.T) {
		srv, session := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, errors.New("write error"))
		c, w := newTestContext(t, http.MethodPatch, "/recipe/3", `{"name": "Soup"}`)

		srv.UpdateRecipe(c, 3, api.UpdateRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
	})
}

func TestSoftDeleteRecipe(t *testing.T) {
	t.Run("Successful case", func(t *testing.T) {
		srv, session := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, nil)
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3", "")

		srv.SoftDeleteRecipe(c, 3, api.SoftDeleteRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "soft deleted")
	})

	t.Run("Unauthorized case", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3", "")

		srv.SoftDeleteRecipe(c, 3, api.SoftDeleteRecipeParams{XUserID: 2})

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("Write error", func(t *testing.T) {
		srv, session := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, errors.New("write error"))
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3", "")

		srv.SoftDeleteRecipe(c, 3, api.SoftDeleteRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
	})
}

func TestHardDeleteRecipe(t *testing.T) {
	t.Run("Successful case, creator is unknown but user is allowed", func(t *testing.T) {
		srv, session := newRecipeTestServer(recipeLookupResult(nil, 7), false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, nil)
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3/hard-delete", "")

		srv.HardDeleteRecipe(c, 3, api.HardDeleteRecipeParams{XUserID: 7})

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "hard deleted")
	})

	t.Run("Unauthorized case without creator", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(nil, 0), false)
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3/hard-delete", "")

		srv.HardDeleteRecipe(c, 3, api.HardDeleteRecipeParams{XUserID: 2})

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("Unauthorized case", func(t *testing.T) {
		srv, _ := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3/hard-delete", "")

		srv.HardDeleteRecipe(c, 3, api.HardDeleteRecipeParams{XUserID: 2})

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("Write error", func(t *testing.T) {
		srv, session := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, errors.New("write error"))
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3/hard-delete", "")

		srv.HardDeleteRecipe(c, 3, api.HardDeleteRecipeParams{XUserID: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
	})
}
