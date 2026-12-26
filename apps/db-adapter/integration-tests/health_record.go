package integration_tests

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const (
	keyEventId  = "event_id"
	keyOnsetAge = "onset_age"
	keyDate     = "date"
	keyReview   = "health_review"
	keyCause    = "cause_of_death"
	unknownId   = "unknown"
	onsetAge    = 7
	recordLimit = 200
	noteTooLong = 2001
)

func testHealthConsent(t *testing.T, f *family) {
	termId := f.term(t).Id
	fields := recordFields(termId, api.Family)
	refused := func(method, path string, payload any) {
		t.Helper()

		var answer struct {
			Msg string `json:"msg"`
		}
		f.call(t, method, path, f.me, http.StatusForbidden, payload, &answer)
		require.Equal(t, "consent to storing health data is required", answer.Msg)
	}

	refused(http.MethodPost, recordsPath(f.me), fields)
	refused(http.MethodPost, recordsPath(f.partner), fields)
	// Reading needs none.
	require.Empty(t, f.records(t, f.me, f.me).Records)

	f.consent(t, f.me)
	require.NotNil(t, f.settings(t, f.me).HealthConsentAt)
	require.Greater(t, *f.settings(t, f.me).HealthConsentAt, 1)
	own := f.addRecord(t, f.me, f.me, fields)
	managed := f.addRecord(t, f.me, f.partner, fields)

	// Another setting leaves consent and records alone.
	f.call(t, http.MethodPatch, "/settings", f.me, http.StatusOK, map[string]any{themeKey: darkTheme}, nil)
	require.NotNil(t, f.settings(t, f.me).HealthConsentAt)
	require.Len(t, f.records(t, f.me, f.me).Records, 1)

	var settings api.UserSettings
	f.call(t, http.MethodPatch, "/settings", f.me, http.StatusOK, map[string]any{keyConsent: false}, &settings)
	require.Nil(t, settings.HealthConsentAt)
	require.Equal(t, darkTheme, *settings.Theme)
	require.Empty(t, f.records(t, f.me, f.me).Records)
	require.Len(t, f.records(t, f.me, f.partner).Records, 1, "records of others are not the writer's own")

	refused(http.MethodPost, recordsPath(f.me), fields)
	refused(http.MethodPatch, "/health-record/"+managed.Id,
		map[string]any{keyVersion: managed.Version, keyChanges: map[string]any{keyNote: "x"}})
	// Hiding and removing data is always possible.
	refused(http.MethodPatch, "/health-record/"+managed.Id,
		map[string]any{keyVersion: managed.Version, keyChanges: map[string]any{keyVisibility: "close"}})
	refused(http.MethodPatch, "/health-record/"+managed.Id, map[string]any{
		keyVersion: managed.Version, keyChanges: map[string]any{keyVisibility: api.Private, keyNote: "x"},
	})
	managed = f.changeRecord(t, f.me, managed.Id, managed.Version, http.StatusOK,
		map[string]any{keyVisibility: api.Private})
	require.Equal(t, api.Private, managed.Visibility)
	f.deleteRecord(t, f.me, managed.Id, managed.Version, http.StatusOK)

	f.consent(t, f.me)
	require.Empty(t, f.records(t, f.me, f.me).Records, "consenting again brings nothing back")
	f.deleteRecord(t, f.me, own.Id, own.Version, http.StatusNotFound)
}

func (f *family) claim(t *testing.T, adminId, personId int) {
	t.Helper()

	code := uuid.NewString()
	f.call(t, http.MethodPatch, fmt.Sprintf("/person/%d", personId), adminId, http.StatusOK,
		map[string]any{keyInviteCode: code}, nil)
	f.call(t, http.MethodPatch, "/person/google/"+uuid.NewString(), 0, http.StatusOK,
		map[string]any{keyPerson: map[string]any{}, keyInviteCode: code}, nil)
}

func testHealthClaim(t *testing.T, f *family) {
	f.consent(t, f.me)
	termId := f.term(t).Id
	claimed := f.relative(t, f.me, "claimed", "child")
	for _, visibility := range everything {
		f.addRecord(t, f.me, claimed, recordFields(termId, visibility))
	}
	untouched := f.addRecord(t, f.me, f.partner, recordFields(termId, api.Family))

	// One request waits for someone else only, the other for the admin who answers for the profile.
	f.connect(t, f.me, claimed, f.outsider, http.StatusAccepted, asSibling)
	asking := f.login(t, "asking")
	f.connect(t, asking, asking, claimed, http.StatusAccepted, asSibling)
	require.Len(t, f.requests(t, f.outsider), 1)
	f.claim(t, f.me, claimed)

	require.Empty(t, f.requests(t, f.outsider), "it would make them siblings without asking the new owner")
	open := f.requests(t, claimed)
	require.Len(t, open, 1)
	require.True(t, open[0].CanAnswer)

	found := f.records(t, claimed, claimed)
	require.True(t, found.CanEdit)
	require.Len(t, found.Records, len(everything))
	for i := range found.Records {
		require.Equal(t, api.Private, found.Records[i].Visibility)
	}
	require.True(t, *f.settings(t, claimed).HealthReview)
	require.Nil(t, f.settings(t, claimed).HealthConsentAt)
	require.Nil(t, f.settings(t, f.me).HealthReview)

	// The former admin is now only the parent.
	former := f.records(t, f.me, claimed)
	require.False(t, former.CanEdit)
	require.Empty(t, former.Records)
	f.deleteRecord(t, f.me, found.Records[0].Id, found.Records[0].Version, http.StatusNotFound)
	f.call(t, http.MethodPost, recordsPath(claimed), f.me, http.StatusForbidden, recordFields(termId, api.Family), nil)
	require.Equal(t, untouched.Visibility, f.records(t, f.me, f.partner).Records[0].Visibility)

	f.call(t, http.MethodPatch, "/settings", claimed, http.StatusBadRequest, map[string]any{keyReview: true}, nil)
	f.call(t, http.MethodPatch, "/settings", claimed, http.StatusOK, map[string]any{keyReview: false}, nil)
	require.Nil(t, f.settings(t, claimed).HealthReview)

	empty := f.relative(t, f.me, "without-records", "child")
	f.claim(t, f.me, empty)
	require.Nil(t, f.settings(t, empty).HealthReview)
}

// testHealthRemoval checks that records are unreachable or gone with the person, and that terms stay.
func testHealthRemoval(t *testing.T, f *family) {
	f.consent(t, f.me)
	term := f.term(t)
	child := f.relative(t, f.me, "removed", "child")
	record := f.addRecord(t, f.me, child, recordFields(term.Id, api.Family))

	f.person(t, http.MethodDelete, f.me, child, http.StatusOK)
	f.call(t, http.MethodGet, recordsPath(child), f.me, http.StatusUnauthorized, nil, nil)
	f.call(t, http.MethodPost, recordsPath(child), f.me, http.StatusUnauthorized, recordFields(term.Id, api.Family), nil)
	f.changeRecord(t, f.me, record.Id, record.Version, http.StatusNotFound, map[string]any{keyNote: "x"})
	f.deleteRecord(t, f.me, record.Id, record.Version, http.StatusNotFound)
	f.hardDelete(t, f.me, child, http.StatusOK)
	f.deleteRecord(t, f.me, record.Id, record.Version, http.StatusNotFound)

	f.consent(t, f.sibling)
	own := f.addRecord(t, f.sibling, f.sibling, recordFields(term.Id, api.Family))
	f.addRecord(t, f.me, f.partner, recordFields(term.Id, api.Family))
	f.call(t, http.MethodDelete, "/account", f.sibling, http.StatusOK, nil, nil)
	f.call(t, http.MethodGet, recordsPath(f.sibling), f.me, http.StatusUnauthorized, nil, nil)
	f.deleteRecord(t, f.me, own.Id, own.Version, http.StatusNotFound)

	// Records about others outlive the account of who wrote them.
	other := f.login(t, "second-admin")
	f.relate(t, f.me, other, asSibling)
	f.admin(t, http.MethodPost, f.me, f.partner, other, http.StatusOK)
	f.call(t, http.MethodDelete, "/account", f.me, http.StatusOK, nil, nil)
	require.Len(t, f.records(t, other, f.partner).Records, 1)

	require.Equal(t, []api.ConditionTerm{term}, f.searchTerms(t, other, term.Names[0].Name, ""))
}

func testHealthExport(t *testing.T, f *family) {
	f.consent(t, f.me)
	term := f.term(t)
	f.call(t, http.MethodPost, "/condition-terms/"+term.Id+"/names", f.me, http.StatusOK,
		map[string]any{keyName: "Magyar " + term.Id, keyLanguage: hungarian}, nil)
	event := f.createEvent(t)

	fields := recordFields(term.Id, api.Private)
	fields[keyNote], fields[keyDate], fields[keyOnsetAge] = "my own note", "2001-02", onsetAge
	fields[keyCause], fields[keyEventId] = true, event.Id
	f.addRecord(t, f.me, f.me, fields)
	other := recordFields(term.Id, api.Family)
	other[keyNote] = "partner note"
	f.addRecord(t, f.me, f.partner, other)

	var export api.AccountExport
	f.call(t, http.MethodGet, "/account/export", f.me, http.StatusOK, nil, &export)
	require.Len(t, export.HealthRecords, 1)
	record := export.HealthRecords[0]
	require.NotZero(t, record["updated_at"])
	delete(record, "updated_at")
	require.Equal(t, map[string]any{
		keyCategory: anyCondition, "names": []any{term.Names[0].Name, "Magyar " + term.Id},
		keyCertainty: diagnosed, keyVisibility: string(api.Private), keyNote: "my own note", keyDate: "2001-02",
		keyOnsetAge: float64(onsetAge), keyCause: true,
		"life_event": map[string]any{keyDescription: "Lake holiday", keyFrom: nil},
	}, record)

	f.call(t, http.MethodGet, "/account/export", f.sibling, http.StatusOK, nil, &export)
	require.Empty(t, export.HealthRecords)
}

func testHealthEditing(t *testing.T, f *family) {
	f.consent(t, f.me)
	term, second := f.term(t), f.term(t)

	record := f.addRecord(t, f.me, f.me, map[string]any{keyTermId: term.Id, keyCertainty: "family_says"})
	require.Equal(t, api.Private, record.Visibility, "private unless said otherwise")
	require.False(t, record.CauseOfDeath)
	require.Equal(t, 1, record.Version)
	require.Equal(t, term, record.Term)

	invalid := []map[string]any{
		{keyOnsetAge: 131}, {keyOnsetAge: -1}, {keyDate: "1950-02-30"}, {keyDate: "2999"}, {keyVisibility: "public"},
		{keyCertainty: "maybe"}, {keyNote: strings.Repeat("a", noteTooLong)}, {keyTermId: unknownId}, {keyEventId: unknownId},
	}
	for _, change := range invalid {
		fields := recordFields(term.Id, api.Private)
		for key, value := range change {
			fields[key] = value
		}
		f.call(t, http.MethodPost, recordsPath(f.me), f.me, http.StatusBadRequest, fields, nil)
		f.changeRecord(t, f.me, record.Id, 1, http.StatusBadRequest, change)
	}
	for _, change := range []map[string]any{
		{}, {keyTermId: nil}, {keyCertainty: nil}, {keyVisibility: nil}, {keyCause: nil},
		{"Note": "x"}, {"updated_by_id": 1}, {keyVersion: 7},
	} {
		f.changeRecord(t, f.me, record.Id, 1, http.StatusBadRequest, change)
	}
	require.Len(t, f.records(t, f.me, f.me).Records, 1)

	filled := f.changeRecord(t, f.me, record.Id, 1, http.StatusOK, map[string]any{
		keyNote: "n", keyDate: "1999", keyOnsetAge: 0, keyTermId: second.Id, keyVisibility: "close",
	})
	require.Equal(t, second, filled.Term)
	require.Equal(t, 0, *filled.OnsetAge)
	require.Equal(t, api.Close, filled.Visibility)

	partial := f.changeRecord(t, f.me, record.Id, 2, http.StatusOK, map[string]any{keyVisibility: "family"})
	require.Equal(t, "n", *partial.Note, "what is not sent stays")
	require.Equal(t, "1999", *partial.Date)

	cleared := f.changeRecord(t, f.me, record.Id, 3, http.StatusOK,
		map[string]any{keyNote: nil, keyDate: nil, keyOnsetAge: nil})
	require.Nil(t, cleared.Note)
	require.Nil(t, cleared.Date)
	require.Nil(t, cleared.OnsetAge)
	require.Equal(t, []api.HealthRecord{cleared}, f.records(t, f.me, f.me).Records)

	var conflict api.HealthRecordConflict
	f.call(t, http.MethodPatch, "/health-record/"+record.Id, f.me, http.StatusConflict,
		map[string]any{keyVersion: 3, keyChanges: map[string]any{keyNote: "late"}}, &conflict)
	require.Equal(t, cleared, *conflict.Current)
	f.deleteRecord(t, f.me, record.Id, 3, http.StatusConflict)

	var first, other int
	body := `{"version": 4, "changes": {"note": "edited"}}`
	together(
		func() { first = f.status(t, http.MethodPatch, "/health-record/"+record.Id, f.me, body) },
		func() { other = f.status(t, http.MethodPatch, "/health-record/"+record.Id, f.me, body) },
	)
	require.ElementsMatch(t, []int{http.StatusOK, http.StatusConflict}, []int{first, other})

	f.changeRecord(t, f.me, unknownId, 1, http.StatusNotFound, map[string]any{keyNote: "x"})
	edited := f.records(t, f.me, f.me).Records[0]
	f.deleteRecord(t, f.me, record.Id, edited.Version, http.StatusOK)
}

func testHealthLimit(t *testing.T, f *family) {
	f.consent(t, f.me)
	fields := recordFields(f.term(t).Id, api.Private)
	for range recordLimit - 1 {
		f.addRecord(t, f.me, f.me, fields)
	}

	var results [4]int
	calls := make([]func(), len(results))
	encoded, err := json.Marshal(fields)
	require.NoError(t, err)
	for i := range calls {
		calls[i] = func() { results[i] = f.status(t, http.MethodPost, recordsPath(f.me), f.me, string(encoded)) }
	}
	together(calls...)
	require.ElementsMatch(t, []int{
		http.StatusOK, http.StatusBadRequest, http.StatusBadRequest, http.StatusBadRequest,
	}, results[:])
	require.Len(t, f.records(t, f.me, f.me).Records, recordLimit)
}

// testHealthEvents checks that a link to a life event is only kept and shown while it may be.
func testHealthEvents(t *testing.T, f *family) {
	f.consent(t, f.me)
	termId := f.term(t).Id
	linked := func(userId int) *string {
		t.Helper()

		records := f.records(t, userId, f.me).Records
		require.Len(t, records, 1)

		return records[0].EventId
	}

	event := f.createEvent(t, f.sibling)
	var notMine api.LifeEvent
	f.call(t, http.MethodPost, fmt.Sprintf("/person/%d/life-events", f.sibling), f.sibling, http.StatusOK,
		map[string]any{keyEvent: map[string]any{}, keyParticipants: []int{f.me}}, &notMine)

	fields := recordFields(termId, api.Family)
	fields[keyEventId] = notMine.Id
	// Only invited, not taking part.
	f.call(t, http.MethodPost, recordsPath(f.me), f.me, http.StatusBadRequest, fields, nil)

	fields[keyEventId] = event.Id
	record := f.addRecord(t, f.me, f.me, fields)
	require.Equal(t, event.Id, *record.EventId)
	require.Equal(t, event.Id, *linked(f.sibling))

	// The event stays with the sibling, but is no longer one of mine.
	f.answer(t, event.Id, f.sibling, f.sibling, http.StatusOK, true)
	f.remove(t, event.Id, f.me, f.me, http.StatusOK)
	require.Nil(t, linked(f.me))
	require.Nil(t, linked(f.sibling))
	// A change of something else does not ask for the link to still hold.
	changed := f.changeRecord(t, f.me, record.Id, record.Version, http.StatusOK, map[string]any{keyNote: "x"})

	deleted := f.createEvent(t)
	changed = f.changeRecord(t, f.me, record.Id, changed.Version, http.StatusOK,
		map[string]any{keyEventId: deleted.Id})
	require.Equal(t, deleted.Id, *changed.EventId)
	f.call(t, http.MethodDelete, fmt.Sprintf("/life-event/%s?version=%d", deleted.Id, deleted.Version),
		f.me, http.StatusOK, nil, nil)
	require.Nil(t, linked(f.me))

	last := f.createEvent(t)
	changed = f.changeRecord(t, f.me, record.Id, changed.Version, http.StatusOK, map[string]any{keyEventId: last.Id})
	cleared := f.changeRecord(t, f.me, record.Id, changed.Version, http.StatusOK, map[string]any{keyEventId: nil})
	require.Nil(t, cleared.EventId)
}
