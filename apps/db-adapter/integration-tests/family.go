package integration_tests

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// Payload keys used across the tests.
const (
	keyDescription  = "description"
	keyEvent        = "event"
	keyLat          = "lat"
	keyLng          = "lng"
	keyLocation     = "location"
	keyParticipants = "participant_ids"
	keyRelationship = "relationship"
	keyVerified     = "verified"
	keyType         = "type"
	keyFrom         = "from"
	keyTo           = "to"
	holiday         = "holiday"
	keyStops        = "stops"
	travelType      = "travel"
	keyPhotos       = "photos"
)

// family is a set of new people for tests that must not depend on what other tests created.
type family struct {
	client *http.Client
	uri    string
	// me, sibling and outsider have their own login. sibling is my sibling, outsider is not related.
	me, sibling, outsider int
	// partner is my spouse, has no login and is managed by me.
	partner int
}

func newFamily(t *testing.T, uri string, client *http.Client) *family {
	t.Helper()

	f := &family{uri: uri, client: client}
	f.me = f.login(t, "me")
	f.sibling = f.login(t, "sibling")
	f.outsider = f.login(t, "outsider")
	f.relate(t, f.me, f.sibling, "sibling")
	f.partner = f.relative(t, f.me, "partner", "spouse")

	return f
}

func (f *family) url(format string, args ...any) string {
	return f.uri + fmt.Sprintf(format, args...)
}

func personPayload(name string) map[string]any {
	return map[string]any{
		keyFirstName: name, "last_name": "Test", "born": "1990-06-01", "limit": 100,
		"mothers_first_name": "Mary", "mothers_last_name": "Smith", "email": name + "@example.com",
	}
}

func (f *family) post(t *testing.T, url string, userId int, payload any) map[string]any {
	t.Helper()

	encoded, err := json.Marshal(payload)
	require.NoError(t, err)
	status, body := doJSON(t, f.client, http.MethodPost, url, userId, encoded)
	require.Equal(t, http.StatusOK, status, body)

	return body
}

// login creates a person with their own login.
func (f *family) login(t *testing.T, name string) int {
	t.Helper()

	return int(f.post(t, f.url("/person/google/%s", uuid.NewString()), 0, personPayload(name))["Id"].(float64))
}

// relative creates a person without a login, managed by userId.
func (f *family) relative(t *testing.T, userId int, name, relation string) int {
	t.Helper()

	body := f.post(t, f.url("/person_and_relationship/%d", userId), userId, map[string]any{
		keyPerson: personPayload(name), keyType: relation, keyRelationship: map[string]any{keyVerified: true},
	})

	return int(body["person"].(map[string]any)["Id"].(float64))
}

// relate asks for a relationship as userId and agrees to it as otherId.
func (f *family) relate(t *testing.T, userId, otherId int, relation string) {
	t.Helper()

	f.connect(t, userId, userId, otherId, http.StatusAccepted, relation)
	requests := f.requests(t, otherId)
	require.Len(t, requests, 1)
	f.call(t, http.MethodPost, "/relationship-request/"+requests[0].Id, otherId, http.StatusOK, nil, nil)
}

// connect asks for a relationship between two people as userId.
func (f *family) connect(t *testing.T, userId, id1, id2, wantStatus int, relation string) {
	t.Helper()

	status := f.send(t, http.MethodPost, f.url("/relationship"), userId, map[string]any{
		"id1": id1, "id2": id2, keyType: relation, keyRelationship: map[string]any{keyVerified: true},
	})
	require.Equal(t, wantStatus, status)
}

func (f *family) requests(t *testing.T, userId int) []api.RelationshipRequest {
	t.Helper()

	var found api.RelationshipRequests
	f.call(t, http.MethodGet, "/relationship-requests", userId, http.StatusOK, nil, &found)

	return found.Requests
}

// send is for the relationship endpoints, which answer with lists instead of objects.
func (f *family) send(t *testing.T, method, url string, userId int, payload any) int {
	t.Helper()

	encoded, err := json.Marshal(payload)
	require.NoError(t, err)
	req, err := http.NewRequestWithContext(t.Context(), method, url, bytes.NewReader(encoded))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-User-ID", strconv.Itoa(userId))

	resp, err := f.client.Do(req)
	require.NoError(t, err)
	defer resp.Body.Close()

	return resp.StatusCode
}
