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
	female    = "female"
	male      = "male"
	biologic  = "biological"
	unrelated = "" // no lineage given
)

// kin adds a relative of personId with a recorded sex and lineage, acting as userId.
func (f *family) kin(t *testing.T, userId, personId int, name, relation, sex, lineage string) int {
	t.Helper()

	person := personPayload(name)
	if sex != "" {
		person["biological_sex"] = sex
	}
	relationship := map[string]any{}
	if lineage != unrelated {
		relationship[keyLineage] = lineage
	}
	body := f.post(t, f.url("/person_and_relationship/%d", personId), userId, map[string]any{
		keyPerson: person, keyType: relation, keyRelationship: relationship,
	})

	return int(body["person"].(map[string]any)["Id"].(float64))
}

func (f *family) familyHealth(t *testing.T, userId int) api.FamilyHealth {
	t.Helper()

	var found api.FamilyHealth
	f.call(t, http.MethodGet, "/family-health", userId, http.StatusOK, nil, &found)

	return found
}

// patterns describes, for one term, the degree and side of each person listed.
func patterns(found api.FamilyHealth, termId string) map[int]string {
	listed := map[int]string{}
	for _, group := range found.Groups {
		if group.Term.Id != termId {
			continue
		}
		for i := range group.Entries {
			e := &group.Entries[i]
			listed[e.Person.Id] = fmt.Sprintf("%d/%d %s", e.Up, e.Down, e.Side)
		}
	}

	return listed
}

// checkPatternAccess compares what is listed about each relative with what the records endpoint gives.
func (f *family) checkPatternAccess(t *testing.T, userId int, relatives []int) {
	t.Helper()

	listed := map[int]int{}
	for _, group := range f.familyHealth(t, userId).Groups {
		for i := range group.Entries {
			listed[group.Entries[i].Person.Id]++
		}
	}

	for _, id := range relatives {
		want := 0
		status, _ := doJSON(t, f.client, http.MethodGet, f.uri+recordsPath(id), userId, nil)
		if status == http.StatusOK {
			records := f.records(t, userId, id).Records
			for i := range records {
				if records[i].Term.Category != api.Infection {
					want++
				}
			}
		}
		require.Equal(t, want, listed[id], "records of %d seen by %d", id, userId)
	}
}

// patternFamily is three generations around an owner with a login, everyone else managed by them.
type patternFamily struct {
	// expected are the biological relatives with their degree and side, others are not biological.
	expected map[int]string
	others   []int

	owner, mother, father, grandmother, grandfather, cousin, uncle, double int
}

func newPatternFamily(t *testing.T, f *family) *patternFamily {
	t.Helper()

	p := &patternFamily{owner: f.login(t, "owner")}
	f.consent(t, p.owner)
	add := func(of int, name, relation, sex, lineage string) int {
		return f.kin(t, p.owner, of, name, relation, sex, lineage)
	}

	p.mother = add(p.owner, "mother", asParent, female, biologic)
	p.father = add(p.owner, "father", asParent, male, unrelated)
	p.grandmother = add(p.mother, "grandmother", asParent, female, biologic)
	p.grandfather = add(p.father, "grandfather", asParent, male, biologic)
	aunt := add(p.grandmother, "aunt", asChild, female, biologic)
	p.cousin = add(aunt, "cousin", asChild, male, biologic)
	p.uncle = add(p.grandfather, "uncle", asChild, male, biologic)
	brother := add(p.mother, "brother", asChild, male, biologic)
	f.connect(t, p.owner, p.father, brother, http.StatusOK, asChild)
	half := add(p.mother, "half-sister", asChild, female, biologic)
	niece := add(half, "niece", asChild, female, biologic)
	child := add(p.owner, "child", asChild, female, biologic)
	grandchild := add(child, "grandchild", asChild, male, biologic)
	handSibling := add(p.owner, "hand-sibling", asSibling, female, unrelated)
	handAunt := add(p.mother, "hand-aunt", asSibling, female, unrelated)
	handCousin := add(handAunt, "hand-cousin", asChild, male, biologic)
	p.double = add(aunt, "double-cousin", asChild, female, biologic)
	f.connect(t, p.owner, p.uncle, p.double, http.StatusOK, asChild)

	adoptiveParent := add(p.owner, "adoptive-parent", asParent, female, adoptive)
	stepParent := add(p.owner, "step-parent", asParent, male, "step")
	p.others = []int{
		adoptiveParent, stepParent,
		add(p.owner, "partner", "spouse", female, unrelated),
		add(p.owner, "adopted", asChild, male, adoptive),
		add(p.owner, "unknown-child", asChild, male, "unknown"),
		add(p.mother, "adopted-sibling", asChild, male, adoptive),
		add(adoptiveParent, "adoptive-grandparent", asParent, female, biologic),
		// Linked as a sibling automatically, through a parent who is not biological.
		add(stepParent, "step-sibling", asChild, female, biologic),
	}
	p.others = append(p.others, addStepSiblings(t, f, p)...)

	const sibling = "1/1 own"
	p.expected = map[int]string{
		p.owner: "0/0 own", p.mother: "1/0 maternal", p.father: "1/0 paternal",
		p.grandmother: "2/0 maternal", aunt: "2/1 maternal", p.cousin: "2/2 maternal",
		p.grandfather: "2/0 paternal", p.uncle: "2/1 paternal",
		brother: sibling, half: sibling, niece: "1/2 own", child: "0/1 own", grandchild: "0/2 own",
		handSibling: sibling, handAunt: "2/1 maternal", handCousin: "2/2 maternal", p.double: "2/2 both",
	}

	return p
}

// addStepSiblings adds siblings by hand who each have their own parent, as the owner does.
func addStepSiblings(t *testing.T, f *family, p *patternFamily) []int {
	t.Helper()

	stepSibling := f.kin(t, p.owner, p.owner, "own-step-sibling", asSibling, female, unrelated)
	parent := f.kin(t, p.owner, stepSibling, "their-parent", asParent, female, biologic)
	child := f.kin(t, p.owner, stepSibling, "step-nephew", asChild, male, biologic)

	return []int{stepSibling, parent, child}
}

func (p *patternFamily) relatives() []int {
	ids := []int{}
	for id := range p.expected {
		ids = append(ids, id)
	}

	return ids
}

// testFamilyHealth covers degrees, sides and whose records are listed in a three generation family.
func testFamilyHealth(t *testing.T, f *family) {
	p := newPatternFamily(t, f)
	term := f.term(t).Id
	cancer := f.createTerm(t, "cancer", "Cancer "+uuid.NewString(), http.StatusOK).Id
	infection := f.createTerm(t, "infection", "Infection "+uuid.NewString(), http.StatusOK).Id

	require.Empty(t, f.familyHealth(t, p.owner).Groups)

	for _, id := range append(p.relatives(), p.others...) {
		f.addRecord(t, p.owner, id, recordFields(term, api.Family))
	}
	full := recordFields(cancer, api.Private)
	full[keyNote], full[keyOnsetAge], full[keyCause] = "never shown", onsetAge, true
	f.addRecord(t, p.owner, p.mother, full)
	f.addRecord(t, p.owner, p.grandmother, recordFields(cancer, api.Private))
	f.addRecord(t, p.owner, p.mother, recordFields(infection, api.Family))

	found := f.familyHealth(t, p.owner)
	require.Equal(t, p.expected, patterns(found, term))
	require.Len(t, found.Groups, 2, "infections are left out")
	require.Equal(t, term, found.Groups[0].Term.Id, "what most relatives had comes first")
	for i := 1; i < len(found.Groups[0].Entries); i++ {
		previous, next := found.Groups[0].Entries[i-1], found.Groups[0].Entries[i]
		require.LessOrEqual(t, previous.Up+previous.Down, next.Up+next.Down)
	}
	first := found.Groups[1].Entries[0]
	require.Equal(t, p.mother, first.Person.Id)
	require.Equal(t, "mother", *first.Person.FirstName)
	require.Equal(t, onsetAge, *first.OnsetAge)
	require.True(t, first.CauseOfDeath)
	_, raw := doJSON(t, f.client, http.MethodGet, f.url("/family-health"), p.owner, nil)
	for _, leaked := range []string{"never shown", keyNote, keyVisibility, keyVersion, "updated_at"} {
		require.NotContains(t, fmt.Sprint(raw), leaked)
	}
	f.checkPatternAccess(t, p.owner, p.relatives())

	testOnsetOrder(t, f, p)
	testSharedPatterns(t, f, p, term, cancer)
	testChangedRelatives(t, f, p, term)
}

// testOnsetOrder covers several records of one person for the same term.
func testOnsetOrder(t *testing.T, f *family, p *patternFamily) {
	const early, late = 5, 40
	term := f.term(t).Id
	for _, onset := range []any{nil, late, early} {
		fields := recordFields(term, api.Family)
		if onset != nil {
			fields[keyOnsetAge] = onset
		}
		f.addRecord(t, p.owner, p.uncle, fields)
	}

	for _, group := range f.familyHealth(t, p.owner).Groups {
		if group.Term.Id == term {
			require.Len(t, group.Entries, 3)
			require.Equal(t, early, *group.Entries[0].OnsetAge)
			require.Equal(t, late, *group.Entries[1].OnsetAge)
			require.Nil(t, group.Entries[2].OnsetAge)
		}
	}
}

// testSharedPatterns covers a cousin with a login, of whom only what they share is listed.
func testSharedPatterns(t *testing.T, f *family, p *patternFamily, term, cancer string) {
	f.claim(t, p.owner, p.cousin)
	f.consent(t, p.cousin)
	require.NotContains(t, patterns(f.familyHealth(t, p.owner), term), p.cousin)
	f.addRecord(t, p.cousin, p.cousin, recordFields(term, api.Close))
	before := f.familyHealth(t, p.owner)
	require.NotContains(t, patterns(before, term), p.cousin)
	f.addRecord(t, p.cousin, p.cousin, recordFields(cancer, api.Private))
	require.Equal(t, before, f.familyHealth(t, p.owner))
	f.addRecord(t, p.cousin, p.cousin, recordFields(cancer, api.Family))
	after := f.familyHealth(t, p.owner)
	require.Equal(t, "2/2 maternal", patterns(after, cancer)[p.cousin])
	require.NotContains(t, patterns(after, term), p.cousin)
	f.checkPatternAccess(t, p.owner, p.relatives())
	f.checkPatternAccess(t, p.cousin, p.relatives())

	seen := patterns(f.familyHealth(t, p.cousin), term)
	require.Equal(t, "2/2 maternal", seen[p.owner])
	require.Equal(t, "0/0 own", seen[p.cousin])
}

// testChangedRelatives covers a parent's sex saying nothing about the side, death dates and deleted people.
func testChangedRelatives(t *testing.T, f *family, p *patternFamily, term string) {
	f.call(t, http.MethodPatch, fmt.Sprintf("/person/%d", p.father), p.owner, http.StatusOK,
		map[string]any{"biological_sex": "intersex", "died": "2020-01-02"}, nil)
	found := f.familyHealth(t, p.owner)
	require.Equal(t, "2/1 unknown", patterns(found, term)[p.uncle])
	require.Equal(t, "2/2 both", patterns(found, term)[p.double])
	for i := range found.Groups[0].Entries {
		if person := found.Groups[0].Entries[i].Person; person.Id == p.father {
			require.Equal(t, "2020-01-02", person.Died.String())
		}
	}

	f.person(t, http.MethodDelete, p.owner, p.grandfather, http.StatusOK)
	require.NotContains(t, patterns(f.familyHealth(t, p.owner), term), p.grandfather)
	f.checkPatternAccess(t, p.owner, []int{p.uncle, p.double, p.father})

	f.person(t, http.MethodDelete, p.owner, p.mother, http.StatusOK)
	require.Equal(t, "2/0 maternal", patterns(f.familyHealth(t, p.owner), term)[p.grandmother])

	require.Empty(t, f.familyHealth(t, f.outsider).Groups)
	f.call(t, http.MethodGet, "/family-health", nobody, http.StatusNotFound, nil, nil)
}
