package integration_tests

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const (
	keyVersion    = "version"
	keyChanges    = "changes"
	keyTermId     = "term_id"
	keyCertainty  = "certainty"
	keyVisibility = "visibility"
	keyNote       = "note"
	keyConsent    = "health_consent"
	diagnosed     = "diagnosed"
	asParent      = "parent"
	asChild       = "child"
	asSibling     = "sibling"
	asCousin      = "cousin"
)

var (
	everything   = []api.HealthVisibility{api.Private, api.Close, api.Family}
	closeLevels  = []api.HealthVisibility{api.Close, api.Family}
	familyLevels = []api.HealthVisibility{api.Family}
)

// viewerCase is one row of the access table: what someone may do with the records of a person.
type viewerCase struct {
	name  string
	sees  []api.HealthVisibility
	id    int
	list  int
	edits bool
}

func (f *family) consent(t *testing.T, userId int) {
	t.Helper()

	f.call(t, http.MethodPatch, "/settings", userId, http.StatusOK, map[string]any{keyConsent: true}, nil)
}

// term creates a condition term with a name no other test uses.
func (f *family) term(t *testing.T) api.ConditionTerm {
	t.Helper()

	var term api.ConditionTerm
	f.call(t, http.MethodPost, "/condition-terms", f.me, http.StatusOK, map[string]any{
		keyCategory: anyCondition, keyName: "Term " + uuid.NewString(), keyLanguage: english,
	}, &term)

	return term
}

func recordsPath(personId int) string {
	return fmt.Sprintf("/person/%d/health-records", personId)
}

func (f *family) addRecord(t *testing.T, userId, personId int, fields map[string]any) api.HealthRecord {
	t.Helper()

	var record api.HealthRecord
	f.call(t, http.MethodPost, recordsPath(personId), userId, http.StatusOK, fields, &record)

	return record
}

func recordFields(termId string, visibility api.HealthVisibility) map[string]any {
	return map[string]any{keyTermId: termId, keyCertainty: diagnosed, keyVisibility: visibility}
}

func (f *family) records(t *testing.T, userId, personId int) api.HealthRecords {
	t.Helper()

	var found api.HealthRecords
	f.call(t, http.MethodGet, recordsPath(personId), userId, http.StatusOK, nil, &found)

	return found
}

func (f *family) changeRecord(
	t *testing.T, userId int, id string, version, wantStatus int, changes map[string]any,
) api.HealthRecord {
	t.Helper()

	var record api.HealthRecord
	var result any
	if wantStatus == http.StatusOK {
		result = &record
	}
	f.call(t, http.MethodPatch, "/health-record/"+id, userId, wantStatus,
		map[string]any{keyVersion: version, keyChanges: changes}, result)

	return record
}

func (f *family) deleteRecord(t *testing.T, userId int, id string, version, wantStatus int) {
	t.Helper()

	f.call(t, http.MethodDelete, fmt.Sprintf("/health-record/%s?version=%d", id, version), userId, wantStatus, nil, nil)
}

// checkAccess goes through the list, adding, changing and deleting for every viewer and visibility.
func (f *family) checkAccess(t *testing.T, manager, personId int, termId string, viewers []viewerCase) {
	t.Helper()

	records := map[api.HealthVisibility]api.HealthRecord{}
	for _, visibility := range everything {
		records[visibility] = f.addRecord(t, manager, personId, recordFields(termId, visibility))
	}

	for _, viewer := range viewers {
		t.Run(viewer.name, func(t *testing.T) {
			var found api.HealthRecords
			var result any
			if viewer.list == http.StatusOK {
				result = &found
			}
			f.call(t, http.MethodGet, recordsPath(personId), viewer.id, viewer.list, nil, result)

			want, got := []string{}, []string{}
			for _, visibility := range viewer.sees {
				want = append(want, records[visibility].Id)
			}
			for i := range found.Records {
				got = append(got, found.Records[i].Id)
			}
			require.ElementsMatch(t, want, got)
			require.Equal(t, viewer.edits, found.CanEdit)

			// With consent, so that nothing but the access rule refuses.
			if !viewer.edits {
				f.consent(t, viewer.id)
				wantStatus := http.StatusUnauthorized
				if viewer.list == http.StatusOK {
					wantStatus = http.StatusForbidden
				}
				f.call(t, http.MethodPost, recordsPath(personId), viewer.id, wantStatus,
					recordFields(termId, api.Family), nil)
			}

			for _, visibility := range everything {
				f.checkRecord(t, &viewer, manager, personId, termId, records, visibility)
			}
		})
	}

	// Nothing was changed by those who may not.
	stored := f.records(t, manager, personId).Records
	require.Len(t, stored, len(everything))

	for i := range stored {
		f.deleteRecord(t, manager, stored[i].Id, stored[i].Version, http.StatusOK)
	}
}

func (f *family) checkRecord(
	t *testing.T, viewer *viewerCase, manager, personId int, termId string,
	records map[api.HealthVisibility]api.HealthRecord, visibility api.HealthVisibility,
) {
	t.Helper()

	record := records[visibility]
	refused := http.StatusNotFound
	for _, seen := range viewer.sees {
		if seen == visibility {
			refused = http.StatusForbidden
		}
	}

	if !viewer.edits {
		// The version is wrong on purpose: a conflict would show the record.
		note := map[string]any{keyNote: "by " + viewer.name}
		f.changeRecord(t, viewer.id, record.Id, 0, refused, note)
		f.changeRecord(t, viewer.id, record.Id, record.Version, refused, note)
		f.deleteRecord(t, viewer.id, record.Id, 0, refused)
		f.deleteRecord(t, viewer.id, record.Id, record.Version, refused)

		return
	}

	f.consent(t, viewer.id)
	changed := f.changeRecord(t, viewer.id, record.Id, record.Version, http.StatusOK,
		map[string]any{keyNote: "by " + viewer.name})
	require.Equal(t, record.Version+1, changed.Version)
	records[visibility] = changed

	extra := f.addRecord(t, manager, personId, recordFields(termId, visibility))
	f.deleteRecord(t, viewer.id, extra.Id, extra.Version, http.StatusOK)
	f.deleteRecord(t, viewer.id, extra.Id, extra.Version, http.StatusNotFound)
}

// relativeBy creates a person without a login who is linked to userId with the given lineage.
func (f *family) relativeBy(t *testing.T, userId int, name, relation, lineage string) int {
	t.Helper()

	body := f.post(t, f.url("/person_and_relationship/%d", userId), userId, map[string]any{
		keyPerson: personPayload(name), keyType: relation,
		keyRelationship: map[string]any{keyVerified: true, keyLineage: lineage},
	})

	return int(body["person"].(map[string]any)["Id"].(float64))
}

// relatives is a family of every kind around an owner with a login. Only the owner, admin and sibling have one.
type relatives struct {
	// admins maps those without a login to who created them.
	admins                                                              map[int]int
	owner, admin, sibling, mother, adoptiveParent, child, stepChild     int
	spouse, grandmother, adoptiveGrandparent, uncle, cousin, grandchild int
	cousinSpouse, siblingSpouse, spouseParent, spouseSibling            int
}

func newRelatives(t *testing.T, f *family) *relatives {
	t.Helper()

	r := &relatives{admins: map[int]int{}, owner: f.login(t, "owner")}

	// An admin who is no relative: they were one only until they were made admin.
	r.admin = f.login(t, "unrelated-admin")
	f.relate(t, r.owner, r.admin, asSibling)
	f.admin(t, http.MethodPost, r.owner, r.owner, r.admin, http.StatusOK)
	require.Equal(t, http.StatusOK,
		f.send(t, http.MethodDelete, f.url("/relationship/%d/%d", r.owner, r.admin), r.owner, nil))

	r.sibling = f.login(t, "admin-sibling")
	f.relate(t, r.owner, r.sibling, asSibling)
	f.admin(t, http.MethodPost, r.owner, r.owner, r.sibling, http.StatusOK)

	add := func(userId int, name, relation, lineage string) int {
		id := f.relativeBy(t, userId, name, relation, lineage)
		r.admins[id] = userId

		return id
	}
	r.mother = add(r.owner, "mother", asParent, "biological")
	r.adoptiveParent = add(r.owner, "adoptive-parent", asParent, adoptive)
	r.child = add(r.owner, "own-child", asChild, "biological")
	r.stepChild = add(r.owner, "step-child", asChild, "step")
	r.spouse = f.relative(t, r.owner, "own-spouse", "spouse")
	r.admins[r.spouse] = r.owner
	r.grandmother = add(r.mother, "grandmother", asParent, "biological")
	r.adoptiveGrandparent = add(r.adoptiveParent, "adoptive-grandparent", asParent, "biological")
	r.uncle = add(r.grandmother, "uncle", asChild, "biological")
	r.cousin = add(r.uncle, asCousin, asChild, "biological")
	r.cousinSpouse = f.relative(t, r.cousin, "cousin-spouse", "spouse")
	r.admins[r.cousinSpouse] = r.cousin
	r.grandchild = add(r.child, "grandchild", asChild, "biological")
	r.siblingSpouse = f.relative(t, r.sibling, "sibling-spouse", "spouse")
	r.admins[r.siblingSpouse] = r.sibling
	r.spouseParent = add(r.spouse, "spouse-parent", asParent, "biological")
	r.spouseSibling = add(r.spouseParent, "spouse-sibling", asChild, "biological")

	return r
}

// testHealthAccess covers every kind of viewer of the records of someone with a login.
func testHealthAccess(t *testing.T, f *family) {
	r := newRelatives(t, f)
	f.consent(t, r.owner)

	f.checkAccess(t, r.owner, r.owner, f.term(t).Id, []viewerCase{
		{name: "owner", id: r.owner, list: http.StatusOK, sees: everything, edits: true},
		{name: "unrelated admin", id: r.admin, list: http.StatusOK},
		{name: "sibling who is admin", id: r.sibling, list: http.StatusOK, sees: closeLevels},
		{name: "parent", id: r.mother, list: http.StatusOK, sees: closeLevels},
		{name: "adoptive parent", id: r.adoptiveParent, list: http.StatusOK, sees: closeLevels},
		{name: "child", id: r.child, list: http.StatusOK, sees: closeLevels},
		{name: "step child", id: r.stepChild, list: http.StatusOK, sees: closeLevels},
		{name: "spouse", id: r.spouse, list: http.StatusOK, sees: closeLevels},
		{name: "grandparent", id: r.grandmother, list: http.StatusOK, sees: familyLevels},
		{name: "adoptive grandparent", id: r.adoptiveGrandparent, list: http.StatusOK, sees: familyLevels},
		{name: "uncle", id: r.uncle, list: http.StatusOK, sees: familyLevels},
		{name: asCousin, id: r.cousin, list: http.StatusOK, sees: familyLevels},
		{name: "grandchild", id: r.grandchild, list: http.StatusOK, sees: familyLevels},
		{name: "in-law who sees the profile", id: r.spouseSibling, list: http.StatusOK},
		{name: "parent-in-law", id: r.spouseParent, list: http.StatusUnauthorized},
		{name: "spouse of a sibling", id: r.siblingSpouse, list: http.StatusUnauthorized},
		{name: "spouse of a cousin", id: r.cousinSpouse, list: http.StatusUnauthorized},
		{name: "stranger", id: f.outsider, list: http.StatusUnauthorized},
	})
}

// testManagedHealthAccess covers a person without a login, before and after their death.
func testManagedHealthAccess(t *testing.T, f *family) {
	f.consent(t, f.me)
	mother := f.relative(t, f.me, "mother", asParent)
	child := f.relative(t, f.me, "first-child", asChild)
	managed := f.relative(t, f.me, "managed", asChild)
	// The second admin is only an uncle or aunt of the person.
	f.admin(t, http.MethodPost, f.me, managed, f.sibling, http.StatusOK)

	viewers := []viewerCase{
		{name: "admin who is the parent", id: f.me, list: http.StatusOK, sees: everything, edits: true},
		{name: "admin who is a relative", id: f.sibling, list: http.StatusOK, sees: everything, edits: true},
		{name: asSibling, id: child, list: http.StatusOK, sees: closeLevels},
		{name: "grandparent", id: mother, list: http.StatusOK, sees: familyLevels},
		{name: "stranger", id: f.outsider, list: http.StatusUnauthorized},
	}
	termId := f.term(t).Id
	f.checkAccess(t, f.me, managed, termId, viewers)

	for _, id := range []int{managed, f.me} {
		f.call(t, http.MethodPatch, fmt.Sprintf("/person/%d", id), f.me, http.StatusOK,
			map[string]any{"died": "2020-01-01"}, nil)
	}
	t.Run("after death", func(t *testing.T) {
		f.checkAccess(t, f.me, managed, termId, viewers)
		// Admins can set the date of death, so it must not open anything.
		f.admin(t, http.MethodPost, f.me, f.me, f.sibling, http.StatusOK)
		f.checkAccess(t, f.me, f.me, termId, []viewerCase{
			{name: "owner", id: f.me, list: http.StatusOK, sees: everything, edits: true},
			{name: "admin of the owner", id: f.sibling, list: http.StatusOK, sees: closeLevels},
			{name: "parent", id: mother, list: http.StatusOK, sees: closeLevels},
		})
	})
}
