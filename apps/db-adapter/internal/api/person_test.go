package api

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	memgraphMock "github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func TestCreatePerson(t *testing.T) {
	gin.SetMode(gin.TestMode)

	t.Run("Successful case", func(t *testing.T) {
		mockSession := new(memgraphMock.SessionWithContext)
		mockTransaction := new(memgraphMock.ExplicitTransaction)
		mockResult := new(memgraphMock.Result)
		mockResult.On("Single", mock.Anything).Return(&neo4j.Record{
			Values: []any{dbtype.Node{
				Id: 1}}, //nolint:staticcheck // memgraph still returns the legacy Id
			Keys: []string{"person"},
		}, nil)
		mockDriver := new(memgraphMock.DriverWithContext)
		mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)
		mockSession.On("BeginTransaction", mock.Anything, mock.Anything).Return(mockTransaction, nil)
		mockTransaction.On("Run", mock.Anything, memgraph.CreatePersonCypherQuery, mock.Anything).Return(mockResult, nil).Once()
		mockTransaction.On("Run", mock.Anything, memgraph.CreateAdminRelationshipCypherQuery, mock.Anything).Return(mockResult, nil).Once()
		mockTransaction.On("Commit", mock.Anything).Return(nil)
		mockSession.On("Close", mock.Anything).Return(nil)
		mockTransaction.On("Close", mock.Anything).Return(nil)

		srv := &server{
			db:          mockDriver,
			dbOpTimeout: 5 * time.Second,
		}

		body := `{"first_name": "test-person"}`

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)

		c.Request = httptest.NewRequestWithContext(
			t.Context(), http.MethodPost, "/person", io.NopCloser(strings.NewReader(body)),
		)
		params := api.CreatePersonParams{XUserID: 1}

		srv.CreatePerson(c, params)

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "Id")
	})

	t.Run("Bad request case", func(t *testing.T) {
		srv := &server{}

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)

		c.Request = httptest.NewRequestWithContext(t.Context(), http.MethodPost, "/person", http.NoBody)

		srv.CreatePerson(c, api.CreatePersonParams{})

		assert.Equal(t, http.StatusBadRequest, w.Code)
		assert.Contains(t, w.Body.String(), "msg")
	})

	t.Run("Internal server error case during transaction", func(t *testing.T) {
		mockSession := new(memgraphMock.SessionWithContext)
		mockDriver := new(memgraphMock.DriverWithContext)
		mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)
		mockSession.On("BeginTransaction", mock.Anything, mock.Anything).Return(nil, errors.New("transaction error"))
		mockSession.On("Close", mock.Anything).Return(nil)

		srv := &server{
			db:          mockDriver,
			dbOpTimeout: 5 * time.Second,
		}

		body := `{"first_name": "test-person"}`

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)

		c.Request = httptest.NewRequestWithContext(
			t.Context(), http.MethodPost, "/person", io.NopCloser(strings.NewReader(body)),
		)
		params := api.CreatePersonParams{XUserID: 1}

		srv.CreatePerson(c, params)

		assert.Equal(t, http.StatusInternalServerError, w.Code)
		assert.Contains(t, w.Body.String(), "transaction error")
	})
}

func TestGetPersonById(t *testing.T) {
	gin.SetMode(gin.TestMode)

	t.Run("Successful case", func(t *testing.T) {
		mockSession := new(memgraphMock.SessionWithContext)
		mockDriver := new(memgraphMock.DriverWithContext)
		mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)
		mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(map[string]any{"id": 1}, nil)
		mockSession.On("Close", mock.Anything).Return(nil)

		srv := &server{
			db:          mockDriver,
			dbOpTimeout: 5 * time.Second,
		}

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)

		c.Request = httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/person/1", http.NoBody)
		params := api.GetPersonByIdParams{XUserID: 1}

		srv.GetPersonById(c, 1, params)

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "id")
	})

	t.Run("Unauthorized case", func(t *testing.T) {
		mockSession := new(memgraphMock.SessionWithContext)
		mockDriver := new(memgraphMock.DriverWithContext)
		mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)
		mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(nil, fmt.Errorf("unauthorized"))
		mockSession.On("Close", mock.Anything).Return(nil)

		srv := &server{
			db:          mockDriver,
			dbOpTimeout: 5 * time.Second,
		}

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)

		c.Request = httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/person/1", http.NoBody)
		params := api.GetPersonByIdParams{XUserID: 2}

		srv.GetPersonById(c, 1, params)

		assert.Equal(t, http.StatusUnauthorized, w.Code)
		assert.Contains(t, w.Body.String(), "unauthorized")
	})
}

func TestGetPersonByIdOfSomeoneElse(t *testing.T) {
	gin.SetMode(gin.TestMode)

	const private = "private@example.com"

	testCases := []struct {
		closeErr   error
		name       string
		status     int
		restricted bool
	}{
		{name: "close family gets the detailed profile", status: http.StatusOK},
		{name: "others get the base profile", closeErr: memgraph.ErrNotFound, status: http.StatusOK, restricted: true},
		{name: "nothing is returned if the check fails", closeErr: errors.New("db"), status: http.StatusInternalServerError},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			mockSession := new(memgraphMock.SessionWithContext)
			mockDriver := new(memgraphMock.DriverWithContext)
			mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)
			mockSession.On("Close", mock.Anything).Return(nil)

			read := func(result any, err error) {
				mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(result, err).Once()
			}
			// Not an admin, but the person is in the family tree of the viewer.
			read(nil, memgraph.ErrNotFound)
			read(map[string]any{"people": []any{map[string]any{"id": int64(2)}}}, nil)
			read(dbtype.Node{Props: map[string]any{
				"first_name": "Jane", "email": private, "invite_code": "secret",
			}}, nil)
			read(nil, memgraph.ErrNotFound)
			read(map[string]any{"id": int64(2)}, tc.closeErr)

			srv := &server{db: mockDriver, dbOpTimeout: 5 * time.Second}
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/person/2", http.NoBody)

			srv.GetPersonById(c, 2, api.GetPersonByIdParams{XUserID: 1})

			assert.Equal(t, tc.status, w.Code)
			assert.NotContains(t, w.Body.String(), "secret")

			if tc.status != http.StatusOK {
				assert.NotContains(t, w.Body.String(), private)

				return
			}

			assert.Contains(t, w.Body.String(), "Jane")
			assert.Equal(t, !tc.restricted, strings.Contains(w.Body.String(), private))
			assert.Equal(t, tc.restricted, strings.Contains(w.Body.String(), `"Restricted":true`))
		})
	}
}

func TestSoftDeletePerson(t *testing.T) {
	gin.SetMode(gin.TestMode)

	t.Run("Successful case", func(t *testing.T) {
		mockSession := new(memgraphMock.SessionWithContext)
		mockDriver := new(memgraphMock.DriverWithContext)
		mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)
		mockSession.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, nil)
		mockSession.On("Close", mock.Anything).Return(nil)

		srv := &server{
			db:          mockDriver,
			dbOpTimeout: 5 * time.Second,
		}

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)

		c.Request = httptest.NewRequestWithContext(t.Context(), http.MethodDelete, "/person/1", http.NoBody)
		params := api.SoftDeletePersonParams{XUserID: 1}

		srv.SoftDeletePerson(c, 1, params)

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "deleted")
	})

	t.Run("Unauthorized case", func(t *testing.T) {
		mockSession := new(memgraphMock.SessionWithContext)
		mockDriver := new(memgraphMock.DriverWithContext)
		mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)
		mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(nil, fmt.Errorf("unauthorized"))
		mockSession.On("Close", mock.Anything).Return(nil)

		srv := &server{
			db:          mockDriver,
			dbOpTimeout: 5 * time.Second,
		}

		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)

		c.Request = httptest.NewRequestWithContext(t.Context(), http.MethodDelete, "/person/1", http.NoBody)
		params := api.SoftDeletePersonParams{XUserID: 2}

		srv.SoftDeletePerson(c, 1, params)

		assert.Equal(t, http.StatusUnauthorized, w.Code)
		assert.Contains(t, w.Body.String(), "unauthorized")
	})
}
