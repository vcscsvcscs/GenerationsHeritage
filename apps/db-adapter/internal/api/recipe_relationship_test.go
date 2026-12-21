package api

import (
	"errors"
	"net/http"
	"testing"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const likesBody = `{"id": 1, "relationship": {"favourite": true}}` //nolint:misspell // API field name

func TestCreateRecipeRelationship(t *testing.T) {
	t.Run("Successful case", func(t *testing.T) {
		// the person is the user, the recipe is created by the user
		srv, session := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(dbtype.Relationship{ElementId: "9"}, nil)
		c, w := newTestContext(t, http.MethodPost, "/recipe/3/relationship", likesBody)

		srv.CreateRecipeRelationship(c, 3, api.CreateRecipeRelationshipParams{XUserID: 1})

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Contains(t, w.Body.String(), "ElementId")
	})

	t.Run("Bad request", func(t *testing.T) {
		srv := &server{}
		c, w := newTestContext(t, http.MethodPost, "/recipe/3/relationship", "")

		srv.CreateRecipeRelationship(c, 3, api.CreateRecipeRelationshipParams{XUserID: 1})

		assert.Equal(t, http.StatusBadRequest, w.Code)
	})

	t.Run("User does not manage the person", func(t *testing.T) {
		srv, _ := newRecipeTestServer(nil, false)
		c, w := newTestContext(t, http.MethodPost, "/recipe/3/relationship", likesBody)

		srv.CreateRecipeRelationship(c, 3, api.CreateRecipeRelationshipParams{XUserID: 2})

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("Recipe lookup error", func(t *testing.T) {
		srv, _ := newRecipeTestServer(nil, false)
		c, w := newTestContext(t, http.MethodPost, "/recipe/3/relationship", likesBody)

		srv.CreateRecipeRelationship(c, 3, api.CreateRecipeRelationshipParams{XUserID: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
	})

	t.Run("Write error", func(t *testing.T) {
		srv, session := newRecipeTestServer(recipeLookupResult(int64(1), 0), false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, errors.New("write error"))
		c, w := newTestContext(t, http.MethodPost, "/recipe/3/relationship", likesBody)

		srv.CreateRecipeRelationship(c, 3, api.CreateRecipeRelationshipParams{XUserID: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
	})
}

func TestDeleteRecipeRelationship(t *testing.T) {
	t.Run("Successful case", func(t *testing.T) {
		srv, session := newRecipeTestServer(nil, false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, nil)
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3/relationship?personId=1", "")

		srv.DeleteRecipeRelationship(c, 3, api.DeleteRecipeRelationshipParams{XUserID: 1, PersonId: 1})

		assert.Equal(t, http.StatusOK, w.Code)
	})

	t.Run("Unauthorized case", func(t *testing.T) {
		srv, _ := newRecipeTestServer(nil, false)
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3/relationship?personId=1", "")

		srv.DeleteRecipeRelationship(c, 3, api.DeleteRecipeRelationshipParams{XUserID: 2, PersonId: 1})

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})

	t.Run("Write error", func(t *testing.T) {
		srv, session := newRecipeTestServer(nil, false)
		session.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, errors.New("write error"))
		c, w := newTestContext(t, http.MethodDelete, "/recipe/3/relationship?personId=1", "")

		srv.DeleteRecipeRelationship(c, 3, api.DeleteRecipeRelationshipParams{XUserID: 1, PersonId: 1})

		assert.Equal(t, http.StatusInternalServerError, w.Code)
	})
}
