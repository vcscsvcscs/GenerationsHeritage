package api

import (
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func ptr[T any](value T) *T { return &value }

func TestValidateLifeEvent(t *testing.T) {
	stops := func(stops ...api.EventStop) *[]api.EventStop { return &stops }

	valid := map[string]api.LifeEventInput{
		"empty":            {},
		"year only":        {From: ptr("1943")},
		"mixed precision":  {From: ptr("1950-05-10"), To: ptr("1950")},
		"edge coordinates": {Location: &api.EventLocation{Lat: -90, Lng: 180}},
		"travel": {Type: ptr(api.Travel), Stops: stops(
			api.EventStop{}, api.EventStop{Transport: ptr(api.Submarine), Type: ptr(api.Holiday)},
		)},
		"travel by land": {Type: ptr(api.Travel), Stops: stops(
			api.EventStop{Transport: ptr(api.Train)}, api.EventStop{Transport: ptr(api.Bicycle)},
			api.EventStop{Transport: ptr(api.Walking)}, api.EventStop{Transport: ptr(api.Horse)},
		)},
		"own photo of a stop": {Type: ptr(api.Travel), Stops: stops(
			api.EventStop{Photos: &[]api.Media{{Url: ptr("/api/media/events/e1/x.jpg")}}},
		)},
		"own media":                     {Photos: &[]api.Media{{Url: ptr("/api/media/events/e1/x.jpg")}}},
		"empty stops on a normal event": {Type: ptr(api.Personal), Stops: stops()},
	}
	for name, event := range valid {
		t.Run(name, func(t *testing.T) {
			require.NoError(t, validateLifeEvent("e1", &event))
		})
	}

	invalid := map[string]api.LifeEventInput{
		"media of another event": {Photos: &[]api.Media{{Url: ptr("/api/media/events/e2/x.jpg")}}},
		"stop photo of another event": {Type: ptr(api.Travel), Stops: stops(
			api.EventStop{Photos: &[]api.Media{{Url: ptr("/api/media/events/e2/x.jpg")}}},
		)},
		"too many stop photos": {Type: ptr(api.Travel), Stops: stops(
			api.EventStop{Photos: ptr(make([]api.Media, maxMedia+1))},
		)},
		"media elsewhere":          {Videos: &[]api.Media{{Url: ptr("https://example.com/x.mp4")}}},
		"media without url":        {Audios: &[]api.Media{{}}},
		"too much media":           {Photos: ptr(make([]api.Media, maxMedia+1))},
		"unknown type":             {Type: ptr(api.LifeEventType("party"))},
		"unknown importance":       {Importance: ptr(api.LifeEventImportance("huge"))},
		"latitude":                 {Location: &api.EventLocation{Lat: 90.1}},
		"longitude":                {Location: &api.EventLocation{Lng: -180.1}},
		"empty date":               {From: ptr("")},
		"impossible date":          {From: ptr("2023-02-30")},
		"date with time":           {From: ptr("2023-02-03T00:00:00Z")},
		"reversed period":          {From: ptr("1950-05"), To: ptr("1950-04-30")},
		"long description":         {Description: ptr(strings.Repeat("é", maxTextLength+1))},
		"stops without travel":     {Type: ptr(api.Holiday), Stops: stops(api.EventStop{})},
		"stops without type":       {Stops: stops(api.EventStop{})},
		"nested travel":            {Type: ptr(api.Travel), Stops: stops(api.EventStop{Type: ptr(api.Travel)})},
		"unknown transport":        {Type: ptr(api.Travel), Stops: stops(api.EventStop{Transport: ptr(api.TransportMode("rocket"))})},
		"invalid stop coordinates": {Type: ptr(api.Travel), Stops: stops(api.EventStop{Location: &api.EventLocation{Lat: 91}})},
		"too many stops":           {Type: ptr(api.Travel), Stops: ptr(make([]api.EventStop, maxStops+1))},
	}
	for name, event := range invalid {
		t.Run(name, func(t *testing.T) {
			require.Error(t, validateLifeEvent("e1", &event))
		})
	}
}

func TestLifeEventErrors(t *testing.T) {
	gin.SetMode(gin.TestMode)

	for _, tc := range []struct {
		err    error
		body   string
		status int
	}{
		{status: http.StatusOK},
		{err: memgraph.ErrNotFound, status: http.StatusNotFound},
		{err: memgraph.ErrForbidden, status: http.StatusForbidden},
		{err: memgraph.ErrInvalidTransition, status: http.StatusConflict},
		{
			err:  &memgraph.VersionConflictError{Current: &api.LifeEvent{Version: 7}},
			body: `"version":7`, status: http.StatusConflict,
		},
		{err: &memgraph.InvalidError{Err: errors.New("bad")}, body: "bad", status: http.StatusBadRequest},
		{err: errors.New("db error"), status: http.StatusInternalServerError},
	} {
		srv := mockServer(tc.err, map[string]any{})
		c, w := requestWithBody(http.MethodPatch, "/life-event/x", `{"changes": {"to": null}, "version": 1}`)

		srv.UpdateLifeEvent(c, "x", api.UpdateLifeEventParams{XUserID: 1})
		assert.Equal(t, tc.status, w.Code)
		assert.Contains(t, w.Body.String(), tc.body)
	}
}

func TestUpdateRejectsInvalidChanges(t *testing.T) {
	gin.SetMode(gin.TestMode)

	for _, body := range []string{
		`{"version": 1}`,
		`{"version": 1, "changes": null}`,
		`{"version": 1, "changes": {}}`,
		`{"version": 1, "changes": {"type": null}}`,
		`{"changes": {"to": null}}`,
		`{"version": 1, "changes": {"Description": null}}`,
		`{"version": 1, "changes": {"location": {}}}`,
		`{"version": 1, "changes": {"location": {"lat": null, "lng": 5}}}`,
		`{"version": 1, "changes": {"stops": [{"location": {"lat": 5}}]}}`,
		`{"version": 1, "changes": {"created_by_id": 5}}`,
		`{"version": 1, "changes": {"created_by_id": null}}`,
	} {
		c, w := requestWithBody(http.MethodPatch, "/life-event/x", body)
		mockServer(nil, nil).UpdateLifeEvent(c, "x", api.UpdateLifeEventParams{XUserID: 1})
		assert.Equal(t, http.StatusBadRequest, w.Code, body)
	}
}

func TestAnswerRequiresAccept(t *testing.T) {
	gin.SetMode(gin.TestMode)
	c, w := requestWithBody(http.MethodPatch, "/life-event/x/participants/1", `{}`)

	mockServer(nil, nil).AnswerLifeEventInvite(c, "x", 1, api.AnswerLifeEventInviteParams{XUserID: 1})
	assert.Equal(t, http.StatusBadRequest, w.Code)
}

func TestCreateRejectsMediaAndIncompleteLocations(t *testing.T) {
	gin.SetMode(gin.TestMode)

	for _, event := range []string{
		`{"location": {"description": "home"}}`,
		`{"location": {"lat": 47.5}}`,
		`{"photos": [{"url": "/api/media/events//x.jpg"}]}`,
		`{"type": "travel", "stops": [{"photos": [{"url": "/api/media/events//x.jpg"}]}]}`,
	} {
		c, w := requestWithBody(http.MethodPost, "/person/1/life-events", `{"event": `+event+`}`)
		mockServer(nil, nil).CreateLifeEvent(c, 1, api.CreateLifeEventParams{XUserID: 1})
		assert.Equal(t, http.StatusBadRequest, w.Code, event)
	}
}
