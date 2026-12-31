package integration_tests

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"sync"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// call sends payload and decodes the answer into result, unless that is nil.
func (f *family) call(t *testing.T, method, path string, userId, wantStatus int, payload, result any) {
	t.Helper()

	encoded, err := json.Marshal(payload)
	require.NoError(t, err)
	status, body := doJSON(t, f.client, method, f.uri+path, userId, encoded)
	require.Equal(t, wantStatus, status, "%s %s as %d: %v", method, path, userId, body)

	if result != nil {
		encoded, err = json.Marshal(body)
		require.NoError(t, err)
		require.NoError(t, json.Unmarshal(encoded, result))
	}
}

func (f *family) createEvent(t *testing.T, tagged ...int) *api.LifeEvent {
	t.Helper()

	event := &api.LifeEvent{}
	f.call(t, http.MethodPost, fmt.Sprintf("/person/%d/life-events", f.me), f.me, http.StatusOK, map[string]any{
		keyEvent: map[string]any{keyDescription: "Lake holiday", keyType: holiday}, keyParticipants: tagged,
	}, event)

	return event
}

func (f *family) getEvent(t *testing.T, id string, userId int) *api.LifeEvent {
	t.Helper()

	event := &api.LifeEvent{}
	f.call(t, http.MethodGet, "/life-event/"+id, userId, http.StatusOK, nil, event)

	return event
}

func (f *family) answer(t *testing.T, id string, userId, personId, wantStatus int, accept bool) {
	t.Helper()

	path := fmt.Sprintf("/life-event/%s/participants/%d", id, personId)
	f.call(t, http.MethodPatch, path, userId, wantStatus, map[string]any{"accept": accept}, nil)
}

func (f *family) remove(t *testing.T, id string, userId, personId, wantStatus int) {
	t.Helper()

	f.call(t, http.MethodDelete, fmt.Sprintf("/life-event/%s/participants/%d", id, personId), userId, wantStatus, nil, nil)
}

func (f *family) tag(t *testing.T, id string, userId, wantStatus int, people ...int) {
	t.Helper()

	f.call(t, http.MethodPost, "/life-event/"+id+"/participants", userId, wantStatus, map[string]any{"person_ids": people}, nil)
}

func (f *family) edit(t *testing.T, id string, userId, version, wantStatus int, changes map[string]any, result any) {
	t.Helper()

	f.call(t, http.MethodPatch, "/life-event/"+id, userId, wantStatus, map[string]any{keyVersion: version, keyChanges: changes}, result)
}

func (f *family) search(t *testing.T, userId int, people ...int) []api.LifeEvent {
	t.Helper()

	var found api.LifeEvents
	f.call(t, http.MethodPost, "/life-events/search", userId, http.StatusOK, map[string]any{"person_ids": people}, &found)

	return found.Events
}

func (f *family) invites(t *testing.T, userId int) []api.LifeEventInvite {
	t.Helper()

	var found api.LifeEventInvites
	f.call(t, http.MethodGet, "/life-events/invites", userId, http.StatusOK, nil, &found)

	return found.Invites
}

func statuses(event *api.LifeEvent) map[string]int {
	count := map[string]int{}
	for i := range event.Participants {
		count[string(event.Participants[i].Status)]++
	}

	return count
}

func LifeEventsTest(uri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		for name, test := range map[string]func(*testing.T, *family){
			"travel round trip":     testTravelRoundTrip,
			"editing":               testEditing,
			"accepting":             testAccepting,
			"declining":             testDeclining,
			"managed profiles":      testManagedProfiles,
			"tagging":               testTagging,
			"leaving and deleting":  testLeavingAndDeleting,
			"visibility":            testVisibility,
			"comments":              testEventComments,
			"media":                 testEventMedia,
			"hidden participants":   testHiddenParticipants,
			"asking for relatives":  testRelationshipRequests,
			"declined relatives":    testDeclinedRelationship,
			"managed relatives":     testManagedRelationship,
			"logins":                testLogins,
			"profile access":        testProfileAccess,
			"distant profiles":      testDistantProfileAccess,
			"deleted people":        testDeletedPeople,
			"relationships in tree": testTreeRelationships,
			"settings":              testSettings,
			"deleted settings":      testDeletedSettings,
			"owner rules":           testOwnerRules,
			"new admins":            testNewAdmins,
			"account deletion":      testAccountDeletion,
			"admin removal":         testAdminRemoval,
			"export":                testExport,
			"lineage":               testLineage,
			"private details":       testRelationshipDetails,
			"health access":         testHealthAccess,
			"health audience":       testHealthAudience,
			"family health":         testFamilyHealth,
			"health races":          testHealthRaces,
			"relatives of owners":   testRelativesOfOwner,
			"automatic siblings":    testAutomaticSiblings,
			"managed health access": testManagedHealthAccess,
			"health consent":        testHealthConsent,
			"health claim":          testHealthClaim,
			"health removal":        testHealthRemoval,
			"health export":         testHealthExport,
			"health editing":        testHealthEditing,
			"health limit":          testHealthLimit,
			"health events":         testHealthEvents,
			"condition terms":       testConditionTerms,
		} {
			t.Run(name, func(t *testing.T) {
				test(t, newFamily(t, uri, client))
			})
		}

		for name, test := range map[string]func(*testing.T, *family){
			"concurrent leaving": testConcurrentLeaving,
			"concurrent tagging": testConcurrentTagging,
			"concurrent editing": testConcurrentEditing,
			"double click":       testConcurrentComments,
			"first settings":     testConcurrentSettings,
		} {
			for round := range concurrentRounds {
				t.Run(fmt.Sprint(name, " ", round), func(t *testing.T) {
					t.Parallel()
					test(t, newFamily(t, uri, client))
				})
			}
		}
	}
}

func testTravelRoundTrip(t *testing.T, f *family) {
	event := map[string]any{
		keyType: travelType, "importance": "very_important", keyFrom: "1987-07", keyTo: "1987-08-02",
		keyDescription: "Around the world", keyLocation: map[string]any{keyLat: 47.4979123, keyLng: 179.123456789, keyDescription: "Home"},
		keyStops: []any{
			map[string]any{keyDescription: "Rome", keyLocation: map[string]any{keyLat: 41.9, keyLng: 12.5}},
			map[string]any{keyDescription: "Under the sea", "transport": "submarine", "importance": "small", keyType: "personal", keyFrom: "1987"},
		},
	}

	created := &api.LifeEvent{}
	f.call(t, http.MethodPost, fmt.Sprintf("/person/%d/life-events", f.me), f.me, http.StatusOK, map[string]any{keyEvent: event}, created)

	const longitude = 179.123456789
	stored := f.getEvent(t, created.Id, f.me)
	require.Equal(t, api.Travel, stored.Type)
	require.Equal(t, api.VeryImportant, stored.Importance)
	require.Equal(t, "1987-07", *stored.From)
	require.InDelta(t, longitude, stored.Location.Lng, 0, "coordinates must keep their precision")
	require.Len(t, *stored.Stops, 2)
	require.Equal(t, "Rome", *(*stored.Stops)[0].Description, "stops keep their order")
	require.Equal(t, api.Medium, *(*stored.Stops)[0].Importance, "defaults are filled in")
	require.Equal(t, api.Submarine, *(*stored.Stops)[1].Transport)

	f.edit(t, stored.Id, f.me, stored.Version, http.StatusBadRequest, map[string]any{keyLocation: map[string]any{keyLat: 91, keyLng: 0}}, nil)
	f.call(t, http.MethodPost, fmt.Sprintf("/person/%d/life-events", f.sibling), f.me, http.StatusForbidden,
		map[string]any{keyEvent: event}, nil)
}

func testEditing(t *testing.T, f *family) {
	event := f.createEvent(t, f.sibling)
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, true)

	var edited api.LifeEvent
	f.edit(t, event.Id, f.sibling, event.Version, http.StatusOK, map[string]any{keyType: "personal"}, &edited)
	require.Equal(t, event.Version+1, edited.Version)
	require.Equal(t, "Lake holiday", *edited.Description, "left out fields stay as they are")
	require.Len(t, edited.Participants, 2)
	require.Equal(t, f.sibling, *edited.UpdatedBy.Id)

	var conflict api.LifeEventConflict
	f.edit(t, event.Id, f.me, event.Version, http.StatusConflict, map[string]any{keyDescription: "Mine"}, &conflict)
	require.Equal(t, edited.Version, conflict.Current.Version)
	require.Equal(t, "Lake holiday", *f.getEvent(t, event.Id, f.me).Description, "a conflicting edit changes nothing")

	// What is not allowed depends on the fields that are already there.
	f.edit(t, event.Id, f.me, 2, http.StatusOK, map[string]any{keyFrom: "1950", keyDescription: nil}, &edited)
	stored := f.getEvent(t, event.Id, f.me)
	require.Nil(t, stored.Description, "null clears a field")
	require.Equal(t, "1950", *stored.From)
	f.edit(t, event.Id, f.me, 3, http.StatusBadRequest, map[string]any{keyTo: "1949"}, nil)

	stops := []any{map[string]any{keyDescription: "First"}}
	f.edit(t, event.Id, f.me, 3, http.StatusBadRequest, map[string]any{keyStops: stops}, nil)
	f.edit(t, event.Id, f.me, 3, http.StatusOK, map[string]any{keyType: travelType, keyStops: stops}, &edited)
	f.edit(t, event.Id, f.me, edited.Version, http.StatusBadRequest, map[string]any{keyType: holiday}, nil)
	f.edit(t, event.Id, f.me, edited.Version, http.StatusOK, map[string]any{keyType: holiday, keyStops: nil}, nil)
	require.Nil(t, f.getEvent(t, event.Id, f.me).Stops)
}

func testAccepting(t *testing.T, f *family) {
	event := f.createEvent(t, f.sibling)
	require.Equal(t, map[string]int{"accepted": 1, "pending": 1}, statuses(event))
	require.Empty(t, f.search(t, f.me, f.sibling), "a pending event is not on the invitee's map")

	invites := f.invites(t, f.sibling)
	require.Len(t, invites, 1)
	require.True(t, invites[0].IsMe)
	require.Equal(t, "me", *invites[0].InvitedBy.FirstName)
	require.False(t, invites[0].Event.CanEdit)

	f.edit(t, event.Id, f.sibling, event.Version, http.StatusForbidden, map[string]any{keyDescription: "x"}, nil)
	f.answer(t, event.Id, f.me, f.sibling, http.StatusForbidden, true)
	f.answer(t, event.Id, f.outsider, f.outsider, http.StatusNotFound, true)

	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, true)
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, true) // repeating is fine
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusConflict, false)

	require.Empty(t, f.invites(t, f.sibling))
	require.True(t, f.getEvent(t, event.Id, f.sibling).CanEdit)
	require.Len(t, f.search(t, f.me, f.me, f.sibling), 1, "a shared event is returned once")
}

func testDeclining(t *testing.T, f *family) {
	event := f.createEvent(t, f.sibling)
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, false)
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, false)

	require.Empty(t, f.invites(t, f.sibling))
	require.Equal(t, 1, statuses(f.getEvent(t, event.Id, f.me))["declined"])

	f.tag(t, event.Id, f.me, http.StatusConflict, f.sibling)
	f.remove(t, event.Id, f.me, f.sibling, http.StatusConflict)

	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, true) // changing one's mind
	require.True(t, f.getEvent(t, event.Id, f.sibling).CanEdit)
}

func testManagedProfiles(t *testing.T, f *family) {
	event := f.createEvent(t, f.partner)
	require.Equal(t, 2, statuses(event)["accepted"], "profiles without a login that I manage join at once")

	child := f.login(t, "child")
	f.relate(t, f.me, child, "child")
	event = f.createEvent(t, child)
	f.answer(t, event.Id, child, child, http.StatusOK, true)
	f.tag(t, event.Id, child, http.StatusOK, f.partner)

	invites := f.invites(t, f.me)
	require.Len(t, invites, 1, "I answer for the partner tagged by someone else")
	require.False(t, invites[0].IsMe)
	require.Equal(t, f.partner, *invites[0].Person.Id)
	f.answer(t, event.Id, child, f.partner, http.StatusForbidden, true)
	f.answer(t, event.Id, f.me, f.partner, http.StatusOK, true)

	// Being admin does not allow answering for someone who has their own login.
	f.post(t, f.url("/admin/%d/%d", f.sibling, f.me), f.sibling, nil)
	event = f.createEvent(t, f.sibling)
	require.Equal(t, 1, statuses(event)["pending"])
	f.answer(t, event.Id, f.me, f.sibling, http.StatusForbidden, true)
}

func testTagging(t *testing.T, f *family) {
	event := f.createEvent(t)
	f.tag(t, event.Id, f.sibling, http.StatusForbidden, f.sibling)
	f.tag(t, event.Id, f.me, http.StatusForbidden, f.outsider)
	f.tag(t, event.Id, f.me, http.StatusOK, f.sibling, f.sibling, f.me)
	f.tag(t, event.Id, f.me, http.StatusOK, f.sibling)
	require.Len(t, f.getEvent(t, event.Id, f.me).Participants, 2)

	f.remove(t, event.Id, f.sibling, f.sibling, http.StatusForbidden) // they decline instead
	f.remove(t, event.Id, f.me, f.sibling, http.StatusOK)
	f.remove(t, event.Id, f.me, f.sibling, http.StatusNotFound)
	require.Empty(t, f.invites(t, f.sibling))

	f.call(t, http.MethodPost, fmt.Sprintf("/person/%d/life-events", f.me), f.me, http.StatusForbidden,
		map[string]any{keyEvent: map[string]any{}, keyParticipants: []int{f.outsider}}, nil)
	require.Len(t, f.search(t, f.me, f.me), 1, "a refused tag must not leave a half created event")
}

func testLeavingAndDeleting(t *testing.T, f *family) {
	event := f.createEvent(t, f.sibling)
	remove := func(userId, version, status int) {
		path := "/life-event/" + event.Id + "?" + url.Values{"version": {fmt.Sprint(version)}}.Encode()
		f.call(t, http.MethodDelete, path, userId, status, nil, nil)
	}

	f.remove(t, event.Id, f.me, f.me, http.StatusConflict) // last one, even with an open invite
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, true)
	remove(f.me, event.Version, http.StatusConflict)
	f.remove(t, event.Id, f.me, f.sibling, http.StatusForbidden)

	f.remove(t, event.Id, f.me, f.me, http.StatusOK)
	require.Empty(t, f.search(t, f.me, f.me))
	remove(f.me, event.Version, http.StatusForbidden)
	remove(f.sibling, event.Version+1, http.StatusConflict)
	remove(f.sibling, event.Version, http.StatusOK)
	f.call(t, http.MethodGet, "/life-event/"+event.Id, f.sibling, http.StatusNotFound, nil, nil)
}

func testVisibility(t *testing.T, f *family) {
	// My sibling's spouse sees my sibling, but neither me nor my partner.
	stranger := f.login(t, "stranger")
	f.relate(t, f.sibling, stranger, "spouse")
	event := f.createEvent(t, f.partner, f.sibling)

	f.call(t, http.MethodGet, "/life-event/"+event.Id, f.outsider, http.StatusNotFound, nil, nil)
	require.Empty(t, f.search(t, f.outsider, f.me, f.partner))

	seen := f.search(t, f.sibling, f.me)
	require.Len(t, seen, 1)

	f.call(t, http.MethodGet, "/life-event/"+event.Id, stranger, http.StatusNotFound, nil, nil)
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, true)

	asStranger := f.getEvent(t, event.Id, stranger)
	require.False(t, asStranger.CanEdit)
	hidden := 0
	for i := range asStranger.Participants {
		person := &asStranger.Participants[i].Person
		require.NotEmpty(t, asStranger.Participants[i].Key)
		if person.Hidden {
			require.Nil(t, person.Id)
			require.Nil(t, person.FirstName)
			hidden++
		}
	}
	require.Equal(t, 2, hidden, "the stranger only knows the sibling")

	// An open invite is nobody else's business.
	event = f.createEvent(t, f.sibling)
	child := f.relative(t, f.me, "child", "child")
	require.Equal(t, 0, statuses(f.getEvent(t, event.Id, child))["pending"])
}

func testEventComments(t *testing.T, f *family) {
	event := f.createEvent(t, f.partner)
	path := f.uri + "/life-event/" + event.Id + "/comment"
	commentFlow(t, f.client, path, f.me)
	commentFlow(t, f.client, path, f.sibling)

	for _, id := range []int{f.me, f.sibling} {
		f.post(t, path, id, map[string]any{"message": "How I remember it"})
	}
	f.call(t, http.MethodPost, "/life-event/"+event.Id+"/comment", f.outsider, http.StatusNotFound, map[string]any{"message": "Hi"}, nil)
	f.call(t, http.MethodGet, "/life-event/"+event.Id+"/comment", f.outsider, http.StatusNotFound, nil, nil)

	var entries api.CommentEntries
	f.call(t, http.MethodGet, "/life-event/"+event.Id+"/comment", f.me, http.StatusOK, nil, &entries)
	require.Len(t, entries.Comments, 2)
	require.True(t, *entries.Comments[0].WasThere)
	require.False(t, *entries.Comments[1].WasThere)
	require.Equal(t, 2, f.getEvent(t, event.Id, f.me).CommentCount)
}

func testDeletedPeople(t *testing.T, f *family) {
	shared := f.createEvent(t, f.partner)
	alone := &api.LifeEvent{}
	f.call(t, http.MethodPost, fmt.Sprintf("/person/%d/life-events", f.partner), f.me, http.StatusOK,
		map[string]any{keyEvent: map[string]any{}, keyParticipants: []int{f.sibling}}, alone)

	f.call(t, http.MethodDelete, fmt.Sprintf("/person/%d", f.partner), f.me, http.StatusOK, nil, nil)
	require.Len(t, f.getEvent(t, shared.Id, f.me).Participants, 1, "deleted people are not shown")
	require.True(t, f.getEvent(t, shared.Id, f.me).CanDelete)
	require.Len(t, f.invites(t, f.sibling), 1)

	var deleted struct {
		Events []string `json:"deleted_life_events"`
	}
	f.call(t, http.MethodDelete, fmt.Sprintf("/person/%d/hard-delete", f.partner), f.me, http.StatusOK, nil, &deleted)
	require.Equal(t, []string{alone.Id}, deleted.Events)
	require.Equal(t, 1, statuses(f.getEvent(t, shared.Id, f.me))["accepted"], "shared events survive")
	require.Empty(t, f.invites(t, f.sibling), "events nobody takes part in are removed")
}

// together runs the functions at the same time and waits for them.
func together(functions ...func()) {
	var group sync.WaitGroup
	for _, function := range functions {
		group.Add(1)
		go func() {
			defer group.Done()
			function()
		}()
	}
	group.Wait()
}

func (f *family) status(t *testing.T, method, path string, userId int, body string) int {
	t.Helper()
	status, _ := doJSON(t, f.client, method, f.uri+path, userId, []byte(body))

	return status
}

const concurrentRounds = 8

func testConcurrentLeaving(t *testing.T, f *family) {
	event := f.createEvent(t, f.sibling)
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, true)

	var mine, theirs int
	path := "/life-event/" + event.Id + "/participants/"
	together(
		func() { mine = f.status(t, http.MethodDelete, path+fmt.Sprint(f.me), f.me, "") },
		func() { theirs = f.status(t, http.MethodDelete, path+fmt.Sprint(f.sibling), f.sibling, "") },
	)
	require.ElementsMatch(t, []int{http.StatusOK, http.StatusConflict}, []int{mine, theirs}, "one of them must stay")
}

func testConcurrentTagging(t *testing.T, f *family) {
	event := f.createEvent(t)
	body := fmt.Sprintf(`{"person_ids": [%d]}`, f.sibling)
	var results [5]int
	calls := make([]func(), len(results))
	for i := range calls {
		calls[i] = func() { results[i] = f.status(t, http.MethodPost, "/life-event/"+event.Id+"/participants", f.me, body) }
	}
	together(calls...)
	for _, status := range results {
		require.Equal(t, http.StatusOK, status)
	}
	require.Len(t, f.getEvent(t, event.Id, f.me).Participants, 2)
}

func testConcurrentEditing(t *testing.T, f *family) {
	event := f.createEvent(t)
	var first, second int
	body := `{"version": 1, "changes": {"description": "edited"}}`
	together(
		func() { first = f.status(t, http.MethodPatch, "/life-event/"+event.Id, f.me, body) },
		func() { second = f.status(t, http.MethodPatch, "/life-event/"+event.Id, f.me, body) },
	)
	require.ElementsMatch(t, []int{http.StatusOK, http.StatusConflict}, []int{first, second})
}

func testTreeRelationships(t *testing.T, f *family) {
	child := f.relative(t, f.me, "child", "child")
	f.connect(t, f.me, f.partner, child, http.StatusOK, "child")

	var tree struct {
		Relationships []struct {
			Type           string
			StartId, EndId int
		} `json:"relationships"`
	}
	f.call(t, http.MethodGet, "/family-tree-with-spouses", f.me, http.StatusOK, nil, &tree)

	found := false
	for _, r := range tree.Relationships {
		if r.StartId == f.partner && r.EndId == child {
			found = true
		}
	}
	require.True(t, found, "relationships between two relatives are part of the tree")
}
