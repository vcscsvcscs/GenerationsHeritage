package api

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	memgraphMock "github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph/mock"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func mockServer(writeErr error, writeResult any) *server {
	mockSession := new(memgraphMock.SessionWithContext)
	mockDriver := new(memgraphMock.DriverWithContext)
	mockDriver.On("NewSession", mock.Anything, mock.Anything).Return(mockSession)

	mockSession.On("ExecuteRead", mock.Anything, mock.Anything, mock.Anything).Return(nil, nil)

	if writeErr != nil {
		mockSession.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(nil, writeErr)
	} else {
		mockSession.On("ExecuteWrite", mock.Anything, mock.Anything, mock.Anything).Return(writeResult, nil)
	}

	mockSession.On("Close", mock.Anything).Return(nil)

	return &server{
		db:          mockDriver,
		dbOpTimeout: 2 * time.Second,
	}
}

func requestWithBody(method, url, body string) (*gin.Context, *httptest.ResponseRecorder) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequestWithContext(context.Background(), method, url, bytes.NewBufferString(body))
	c.Request.Header.Set("Content-Type", "application/json")
	return c, w
}

func TestCommentOnPerson(t *testing.T) {
	gin.SetMode(gin.TestMode)
	params := api.CommentOnPersonParams{XUserID: 1}

	testCases := []struct {
		err    error
		name   string
		body   string
		status int
	}{
		{name: "success", body: `{"message": "Hello"}`, status: http.StatusOK},
		{name: "blank message", body: `{"message": "  "}`, status: http.StatusBadRequest},
		{name: "invalid json", body: `{`, status: http.StatusBadRequest},
		{name: "not visible", body: `{"message": "Hi"}`, err: memgraph.ErrProfileNotVisible, status: http.StatusUnauthorized},
		{name: "database error", body: `{"message": "Hi"}`, err: errors.New("db error"), status: http.StatusInternalServerError},
	}

	for _, tc := range testCases {
		t.Run(tc.name, func(t *testing.T) {
			srv := mockServer(tc.err, map[string]any{"ok": true})
			c, w := requestWithBody(http.MethodPost, "/comment", tc.body)

			srv.CommentOnPerson(c, 123, params)
			assert.Equal(t, tc.status, w.Code)
		})
	}
}

func TestEditMissingComment(t *testing.T) {
	gin.SetMode(gin.TestMode)
	srv := mockServer(memgraph.ErrNotFound, nil)
	c, w := requestWithBody(http.MethodPatch, "/comment", `{"message": "Updated"}`)

	srv.EditCommentOnPerson(c, 101, api.EditCommentOnPersonParams{XUserID: 4})
	assert.Equal(t, http.StatusNotFound, w.Code)
}

func TestDeleteComment(t *testing.T) {
	gin.SetMode(gin.TestMode)

	for status, err := range map[int]error{http.StatusOK: nil, http.StatusNotFound: memgraph.ErrNotFound} {
		srv := mockServer(err, nil)
		c, w := requestWithBody(http.MethodDelete, "/comment", "")

		srv.DeleteCommentOnPerson(c, 202, api.DeleteCommentOnPersonParams{XUserID: 5})
		assert.Equal(t, status, w.Code)
	}
}
