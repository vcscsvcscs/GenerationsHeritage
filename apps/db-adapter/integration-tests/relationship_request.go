package integration_tests

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func (f *family) canSee(t *testing.T, userId, personId int) bool {
	t.Helper()

	return f.status(t, http.MethodGet, fmt.Sprintf("/person/%d", personId), userId, "") == http.StatusOK
}

func testRelationshipRequests(t *testing.T, f *family) {
	require.Equal(t, http.StatusUnauthorized, f.send(t, http.MethodPost, f.url("/relationship"), f.outsider, map[string]any{
		"id1": f.me, "id2": f.sibling, keyType: asSibling, keyRelationship: map[string]any{},
	}), "strangers cannot connect other people")
	f.connect(t, f.me, f.me, f.me, http.StatusBadRequest, asSibling)

	f.connect(t, f.outsider, f.outsider, f.me, http.StatusAccepted, "child")
	f.connect(t, f.outsider, f.outsider, f.me, http.StatusAccepted, "parent") // replaces the first one
	require.False(t, f.canSee(t, f.outsider, f.me), "asking does not reveal anything")
	require.False(t, f.canSee(t, f.me, f.outsider))

	sent := f.requests(t, f.outsider)
	require.Len(t, sent, 1)
	require.True(t, sent[0].CanWithdraw)
	require.False(t, sent[0].CanAnswer)
	require.True(t, sent[0].Person2.Hidden)

	received := f.requests(t, f.me)
	require.Len(t, received, 1)
	require.Equal(t, api.RelationshipTypeParent, received[0].Type)
	require.Equal(t, "outsider", *received[0].RequestedBy.FirstName)
	require.True(t, received[0].CanAnswer)

	path := "/relationship-request/" + received[0].Id
	f.call(t, http.MethodPost, path, f.outsider, http.StatusNotFound, nil, nil)
	f.call(t, http.MethodPost, path, f.sibling, http.StatusNotFound, nil, nil)
	f.call(t, http.MethodDelete, path, f.sibling, http.StatusNotFound, nil, nil)
	require.Empty(t, f.requests(t, f.sibling))

	f.call(t, http.MethodPost, path, f.me, http.StatusOK, nil, nil)
	require.True(t, f.canSee(t, f.outsider, f.me))
	require.Empty(t, f.requests(t, f.me))
	require.Empty(t, f.requests(t, f.outsider))

	var stored struct {
		Props api.FamilyRelationship
		Type  string
	}
	f.call(t, http.MethodGet, fmt.Sprintf("/relationship/%d/%d", f.outsider, f.me), f.me, http.StatusOK, nil, &stored)
	require.Equal(t, "Parent", stored.Type, "I am the parent of the outsider")
	require.True(t, *stored.Props.Verified)

	f.connect(t, f.outsider, f.outsider, f.me, http.StatusConflict, asSibling)
}

func testDeclinedRelationship(t *testing.T, f *family) {
	f.connect(t, f.outsider, f.outsider, f.me, http.StatusAccepted, "spouse")
	f.call(t, http.MethodDelete, "/relationship-request/"+f.requests(t, f.outsider)[0].Id, f.outsider, http.StatusOK, nil, nil)
	require.Empty(t, f.requests(t, f.me), "it was withdrawn")

	f.connect(t, f.outsider, f.outsider, f.me, http.StatusAccepted, "spouse")
	f.call(t, http.MethodDelete, "/relationship-request/"+f.requests(t, f.me)[0].Id, f.me, http.StatusOK, nil, nil)
	require.Empty(t, f.requests(t, f.me))
	require.Empty(t, f.requests(t, f.outsider))
	f.connect(t, f.outsider, f.outsider, f.me, http.StatusConflict, "spouse")
	f.connect(t, f.outsider, f.me, f.outsider, http.StatusConflict, "spouse")

	f.relate(t, f.me, f.outsider, "spouse") // changing one's mind
	require.True(t, f.canSee(t, f.outsider, f.me))
}

func testManagedRelationship(t *testing.T, f *family) {
	child := f.relative(t, f.me, "child", "child")
	f.connect(t, f.me, f.partner, child, http.StatusOK, "child") // I manage both, and neither has a login

	// I answer for my partner, who has no login.
	f.connect(t, f.outsider, f.outsider, f.partner, http.StatusAccepted, asSibling)
	require.False(t, f.canSee(t, f.outsider, f.partner))
	requests := f.requests(t, f.me)
	require.Len(t, requests, 1)
	f.call(t, http.MethodPost, "/relationship-request/"+requests[0].Id, f.me, http.StatusOK, nil, nil)
	require.True(t, f.canSee(t, f.outsider, f.partner))

	// Being admin is not enough for someone with their own login: both have to agree here.
	other := f.login(t, "other")
	f.post(t, f.url("/admin/%d/%d", f.sibling, f.me), f.sibling, nil)
	f.connect(t, f.me, f.sibling, other, http.StatusAccepted, "spouse")
	for i, id := range []int{f.sibling, other} {
		require.False(t, f.canSee(t, other, f.sibling), i)
		requests = f.requests(t, id)
		require.Len(t, requests, 1)
		f.call(t, http.MethodPost, "/relationship-request/"+requests[0].Id, id, http.StatusOK, nil, nil)
	}
	require.True(t, f.canSee(t, other, f.sibling))
}

func testLogins(t *testing.T, f *family) {
	f.post(t, f.url("/admin/%d/%d", f.sibling, f.me), f.sibling, nil)
	path := fmt.Sprintf("/person/%d", f.sibling)
	f.call(t, http.MethodPatch, path, f.me, http.StatusBadRequest, map[string]any{"google_id": "mine"}, nil)
	f.call(t, http.MethodPatch, path, f.me, http.StatusForbidden, map[string]any{keyInviteCode: "mine"}, nil)
	f.call(t, http.MethodPatch, path, f.me, http.StatusOK, map[string]any{"middle_name": "Lee"}, nil)

	path = fmt.Sprintf("/person/%d", f.partner)
	code := fmt.Sprint("code", f.partner)
	f.call(t, http.MethodPatch, path, f.me, http.StatusOK, map[string]any{keyInviteCode: code}, nil)
	require.Equal(t, code, f.inviteCode(t, f.me))
	child := f.relative(t, f.me, "child", "child")
	require.Nil(t, f.inviteCode(t, child), "only those who manage the profile see the code")
}

func (f *family) inviteCode(t *testing.T, userId int) any {
	t.Helper()

	var person struct{ Props map[string]any }
	f.call(t, http.MethodGet, fmt.Sprintf("/person/%d", f.partner), userId, http.StatusOK, nil, &person)

	return person.Props["invite_code"]
}

func testEventMedia(t *testing.T, f *family) {
	event := f.createEvent(t)
	photo := map[string]any{"url": "/api/media/events/" + event.Id + "/a.jpg", "name": "Lake", "date": "1987-07-01"}

	elsewhere := map[string]any{"url": "https://example.com/a.jpg"}
	f.edit(t, event.Id, f.me, 1, http.StatusBadRequest, map[string]any{keyPhotos: []any{elsewhere}}, nil)
	f.edit(t, event.Id, f.me, 1, http.StatusOK, map[string]any{keyPhotos: []any{photo}, "audios": []any{}}, nil)

	stored := f.getEvent(t, event.Id, f.me)
	require.Len(t, *stored.Photos, 1)
	require.Equal(t, "Lake", *(*stored.Photos)[0].Name)
	require.Equal(t, "1987-07-01", (*stored.Photos)[0].Date.String())

	f.edit(t, event.Id, f.me, 2, http.StatusOK, map[string]any{keyDescription: "Still there"}, nil)
	require.Len(t, *f.getEvent(t, event.Id, f.me).Photos, 1)
	f.edit(t, event.Id, f.me, 3, http.StatusOK, map[string]any{keyPhotos: nil}, nil)
	require.Nil(t, f.getEvent(t, event.Id, f.me).Photos)

	travel := func(photo map[string]any) map[string]any {
		return map[string]any{keyType: travelType, keyStops: []any{
			map[string]any{keyDescription: "Station"},
			map[string]any{"transport": "train", keyPhotos: []any{photo}},
		}}
	}
	version := f.getEvent(t, event.Id, f.me).Version
	f.edit(t, event.Id, f.me, version, http.StatusBadRequest, travel(elsewhere), nil)
	f.edit(t, event.Id, f.me, version, http.StatusOK, travel(photo), nil)

	stops := *f.getEvent(t, event.Id, f.me).Stops
	require.Nil(t, stops[0].Photos)
	require.Equal(t, api.Train, *stops[1].Transport)
	require.Equal(t, "Lake", *(*stops[1].Photos)[0].Name)
	require.Equal(t, "1987-07-01", (*stops[1].Photos)[0].Date.String())
}

// testHiddenParticipants checks that the answer does not depend on whether someone was invited.
func testHiddenParticipants(t *testing.T, f *family) {
	child := f.relative(t, f.me, "child", "child")
	event := f.createEvent(t, f.sibling)
	f.remove(t, event.Id, child, f.sibling, http.StatusNotFound)
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, false)
	f.remove(t, event.Id, child, f.sibling, http.StatusNotFound)
	f.remove(t, event.Id, child, f.outsider, http.StatusNotFound)
	f.remove(t, event.Id, child, f.me, http.StatusForbidden) // they are shown anyway
}

func testConcurrentComments(t *testing.T, f *family) {
	event := f.createEvent(t)
	for _, path := range []string{"/life-event/" + event.Id + "/comment", fmt.Sprintf("/comment/%d", f.partner)} {
		var results [4]int
		calls := make([]func(), len(results))
		for i := range calls {
			calls[i] = func() { results[i] = f.status(t, http.MethodPost, path, f.me, `{"message": "Hi"}`) }
		}
		together(calls...)
		for _, status := range results {
			require.Equal(t, http.StatusOK, status)
		}

		var entries api.CommentEntries
		f.call(t, http.MethodGet, path, f.me, http.StatusOK, nil, &entries)
		require.Len(t, entries.Comments, 1)
	}
}
