package integration_tests

import (
	"fmt"
	"net/http"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func audiencePath(personId int) string {
	return fmt.Sprintf("/person/%d/health-audience", personId)
}

// checkAudience compares the audience of a person's records with what each of the logins really gets.
func (f *family) checkAudience(t *testing.T, manager, target int, logins []int) api.HealthAudience {
	t.Helper()

	closeOnes, familyOnes := []int{}, []int{}
	for _, viewer := range logins {
		if viewer == target {
			continue
		}

		status, _ := doJSON(t, f.client, http.MethodGet, f.uri+recordsPath(target), viewer, nil)
		if status != http.StatusOK {
			require.Equal(t, http.StatusUnauthorized, status)

			continue
		}

		for _, level := range f.seenLevels(t, viewer, target) {
			switch level {
			case api.Close:
				closeOnes = append(closeOnes, viewer)
			case api.Family:
				familyOnes = append(familyOnes, viewer)
			case api.Private:
				// Only the managers of someone without a login get this.
				require.Equal(t, manager, viewer)
			}
		}
	}

	var audience api.HealthAudience
	f.call(t, http.MethodGet, audiencePath(target), manager, http.StatusOK, nil, &audience)
	ids := func(people []api.EventPerson) []int {
		found := []int{}
		for i := range people {
			require.NotEmpty(t, *people[i].FirstName)
			found = append(found, *people[i].Id)
		}

		return found
	}
	require.ElementsMatch(t, closeOnes, ids(audience.Close), "close of %d", target)
	require.ElementsMatch(t, familyOnes, ids(audience.Family), "family of %d", target)

	return audience
}

// testHealthAudience checks that the list of who can see records agrees with who really can.
func testHealthAudience(t *testing.T, f *family) {
	r := newRelatives(t, f)
	// Family through a sibling link only, so the owner is not in the cousin's tree.
	aunt := f.relative(t, r.mother, "aunt", asSibling)
	r.admins[aunt] = r.mother
	hidden := f.relative(t, aunt, "hidden-cousin", asChild)
	r.admins[hidden] = aunt
	// Far enough below the grandmother to be outside of the tree of her other descendants.
	deep := r.cousin
	for generation := range 3 {
		next := f.relative(t, deep, fmt.Sprintf("deep-%d", generation), asChild)
		r.admins[next] = deep
		deep = next
	}

	logins := []int{r.owner, r.admin, r.sibling, f.outsider}
	for id, admin := range r.admins {
		// The uncle and the step child stay without a login.
		if id != r.uncle && id != r.stepChild {
			f.claim(t, admin, id)
			logins = append(logins, id)
		}
	}
	slices.Sort(logins)

	termId := f.term(t).Id
	targets := []struct{ person, manager int }{
		{r.owner, r.owner},
		{r.mother, r.mother},
		{r.spouse, r.spouse},
		{r.cousin, r.cousin},
		{deep, deep},
		{hidden, hidden},
		{r.uncle, r.grandmother},
		{r.stepChild, r.owner},
	}
	for _, target := range targets {
		f.consent(t, target.manager)
		for _, visibility := range everything {
			f.addRecord(t, target.manager, target.person, recordFields(termId, visibility))
		}
	}

	check := func() {
		t.Helper()

		for _, target := range targets {
			f.checkAudience(t, target.manager, target.person, logins)
		}
	}
	check()

	audience := f.checkAudience(t, r.owner, r.owner, logins)
	in := func(people []api.EventPerson, id int) bool {
		return slices.ContainsFunc(people, func(p api.EventPerson) bool { return *p.Id == id })
	}
	require.True(t, in(audience.Family, r.cousin))
	require.False(t, in(audience.Close, r.cousin))
	require.False(t, in(audience.Family, hidden))
	require.False(t, in(audience.Family, r.owner))
	testAdminInAudience(t, f, termId, in)

	f.call(t, http.MethodGet, audiencePath(r.owner), r.sibling, http.StatusForbidden, nil, nil)
	f.call(t, http.MethodGet, audiencePath(r.owner), r.admin, http.StatusForbidden, nil, nil)
	f.call(t, http.MethodGet, audiencePath(r.owner), f.outsider, http.StatusNotFound, nil, nil)
	f.call(t, http.MethodGet, audiencePath(nobody), r.owner, http.StatusNotFound, nil, nil)

	// A deleted ancestor no longer makes anyone related, but still connects those further away.
	f.person(t, http.MethodDelete, r.grandmother, r.grandmother, http.StatusOK)
	logins = slices.DeleteFunc(logins, func(id int) bool { return id == r.grandmother })
	targets = slices.DeleteFunc(targets, func(target struct{ person, manager int }) bool {
		return target.manager == r.grandmother
	})
	check()
}

// testAdminInAudience covers an aunt who is not in the tree of someone with a login, but sees them as their admin.
func testAdminInAudience(t *testing.T, f *family, termId string, in func([]api.EventPerson, int) bool) {
	niece := f.relative(t, f.me, "niece", asChild)
	f.admin(t, http.MethodPost, f.me, niece, f.sibling, http.StatusOK)
	f.claim(t, f.me, niece)
	f.consent(t, niece)
	for _, visibility := range everything {
		f.addRecord(t, niece, niece, recordFields(termId, visibility))
	}

	audience := f.checkAudience(t, niece, niece, []int{f.me, f.sibling, f.outsider})
	require.True(t, in(audience.Family, f.sibling))
}

// testRelativesOfOwner checks that nobody adds relatives to someone with a login for them.
func testRelativesOfOwner(t *testing.T, f *family) {
	owner := f.login(t, "owner")
	f.relate(t, f.me, owner, asSibling)
	f.admin(t, http.MethodPost, owner, owner, f.me, http.StatusOK)

	for _, relation := range []string{asChild, asParent, asSibling, "spouse"} {
		payload := map[string]any{
			keyPerson: personPayload("added-" + relation), keyType: relation, keyRelationship: map[string]any{},
		}
		path := fmt.Sprintf("/person_and_relationship/%d", owner)
		f.call(t, http.MethodPost, path, f.me, http.StatusForbidden, payload, nil)
		f.call(t, http.MethodPost, path, f.outsider, http.StatusUnauthorized, payload, nil)
		f.call(t, http.MethodPost, path, owner, http.StatusOK, payload, nil)
		// Without a login, admins still do.
		f.call(t, http.MethodPost, fmt.Sprintf("/person_and_relationship/%d", f.partner), f.me, http.StatusOK,
			payload, nil)
	}

	f.call(t, http.MethodPost, f.url("/person_and_relationship/%d", owner)[len(f.uri):], owner,
		http.StatusBadRequest, map[string]any{
			keyPerson: personPayload(asCousin), keyType: asCousin, keyRelationship: map[string]any{},
		}, nil)
}

// unrelatedAdmin creates someone who manages parentId, a relative of userId, without being their relative.
func (f *family) unrelatedAdmin(t *testing.T, userId, parentId int, name string) int {
	t.Helper()

	admin := f.login(t, name)
	f.relate(t, userId, admin, asSibling)
	f.admin(t, http.MethodPost, userId, parentId, admin, http.StatusOK)
	require.Equal(t, http.StatusOK,
		f.send(t, http.MethodDelete, f.url("/relationship/%d/%d", userId, admin), userId, nil))
	f.consent(t, admin)

	return admin
}

func (f *family) seenLevels(t *testing.T, userId, personId int) []api.HealthVisibility {
	t.Helper()

	levels := []api.HealthVisibility{}
	records := f.records(t, userId, personId).Records
	for i := range records {
		levels = append(levels, records[i].Visibility)
	}

	return levels
}

// addChild is relative for an admin adding a child to someone else.
func (f *family) addChild(t *testing.T, adminId, personId int, name string) int {
	t.Helper()

	body := f.post(t, f.url("/person_and_relationship/%d", personId), adminId, map[string]any{
		keyPerson: personPayload(name), keyType: asChild, keyRelationship: map[string]any{},
	})

	return int(body["person"].(map[string]any)["Id"].(float64))
}

// testAutomaticSiblings checks that two people with a login only become siblings if both agree.
func testAutomaticSiblings(t *testing.T, f *family) {
	owner := f.login(t, "owner")
	f.consent(t, owner)
	termId := f.term(t).Id
	for _, visibility := range everything {
		f.addRecord(t, owner, owner, recordFields(termId, visibility))
	}
	mother := f.relative(t, owner, "mother", asParent)

	newborn := f.addChild(t, owner, mother, "newborn")
	require.Equal(t, "Sibling", f.link(t, owner, owner, newborn).Type, "who adds them agrees")

	// Saying "I am a child of your parent" makes them family, not siblings.
	claims := f.unrelatedAdmin(t, owner, mother, "claims-to-be-a-child")
	f.connect(t, claims, mother, claims, http.StatusOK, asChild)
	require.ElementsMatch(t, familyLevels, f.seenLevels(t, claims, owner))
	requests := f.requests(t, owner)
	require.Len(t, requests, 1)
	require.Equal(t, api.RelationshipTypeSibling, requests[0].Type)
	require.True(t, requests[0].CanAnswer)
	require.False(t, f.requests(t, claims)[0].CanAnswer)

	// Saying it again does not ask twice.
	parentLink := f.url("/relationship/%d/%d", mother, claims)
	require.Equal(t, http.StatusOK, f.send(t, http.MethodDelete, parentLink, claims, nil))
	f.connect(t, claims, mother, claims, http.StatusOK, asChild)
	require.Len(t, f.requests(t, owner), 1)

	f.call(t, http.MethodPost, "/relationship-request/"+requests[0].Id, owner, http.StatusOK, nil, nil)
	require.ElementsMatch(t, closeLevels, f.seenLevels(t, claims, owner))

	declined := f.unrelatedAdmin(t, owner, mother, "declined")
	f.connect(t, declined, mother, declined, http.StatusOK, asChild)
	// The one who was accepted is a child of the mother too, and both are asked about the newcomer.
	for _, asked := range []int{owner, claims} {
		open := f.requests(t, asked)
		require.Len(t, open, 1)
		f.call(t, http.MethodDelete, "/relationship-request/"+open[0].Id, asked, http.StatusOK, nil, nil)
	}
	parentLink = f.url("/relationship/%d/%d", mother, declined)
	require.Equal(t, http.StatusOK, f.send(t, http.MethodDelete, parentLink, declined, nil))
	f.connect(t, declined, mother, declined, http.StatusOK, asChild)
	require.Empty(t, f.requests(t, owner), "who declined is not asked again")
	require.ElementsMatch(t, familyLevels, f.seenLevels(t, declined, owner))

	testSiblingsThroughRequest(t, f, termId)
	testSiblingAttacks(t, f, termId)
}

// testSiblingAttacks covers an admin of someone's parent making a profile their sibling and then claiming it.
func testSiblingAttacks(t *testing.T, f *family, termId string) {
	owner := f.login(t, "attacked")
	f.consent(t, owner)
	for _, visibility := range everything {
		f.addRecord(t, owner, owner, recordFields(termId, visibility))
	}
	mother := f.relative(t, owner, "attacked-mother", asParent)
	newborn := f.addChild(t, owner, mother, "attacked-newborn")
	admin := f.unrelatedAdmin(t, owner, mother, "attacker")

	// A new child is a sibling of those without a login at once, but the one with a login is asked.
	added := f.addChild(t, admin, mother, "added-child")
	require.Equal(t, "Sibling", f.link(t, admin, added, newborn).Type)
	open := f.requests(t, owner)
	require.Len(t, open, 1)
	require.True(t, open[0].CanAnswer)
	require.True(t, f.requests(t, admin)[0].CanWithdraw)
	f.call(t, http.MethodDelete, "/relationship-request/"+open[0].Id, admin, http.StatusOK, nil, nil)
	require.Empty(t, f.requests(t, owner))

	fake := f.addChild(t, admin, mother, "fake-child")
	f.claim(t, admin, fake)
	require.ElementsMatch(t, familyLevels, f.seenLevels(t, fake, owner))

	// The same with a profile that was managed already.
	managed := f.relative(t, admin, "managed-dummy", "spouse")
	f.connect(t, admin, mother, managed, http.StatusOK, asChild)
	f.claim(t, admin, managed)
	require.ElementsMatch(t, familyLevels, f.seenLevels(t, managed, owner))
	require.Empty(t, f.requests(t, owner), "claiming drops what did not wait for the claimed person")
}

// testSiblingsThroughRequest covers the sibling links that follow when a parent link is accepted.
func testSiblingsThroughRequest(t *testing.T, f *family, termId string) {
	// The one asking for the parent link is a sibling already agreeing.
	first := f.login(t, "first-child")
	f.consent(t, first)
	f.addRecord(t, first, first, recordFields(termId, api.Close))
	mother := f.relative(t, first, "their-mother", asParent)

	invited := f.login(t, "invited")
	f.connect(t, first, mother, invited, http.StatusAccepted, asChild)
	f.call(t, http.MethodPost, "/relationship-request/"+f.requests(t, invited)[0].Id, invited, http.StatusOK, nil, nil)
	require.ElementsMatch(t, []api.HealthVisibility{api.Close}, f.seenLevels(t, invited, first))
	require.Empty(t, f.requests(t, first))

	// Someone else asking for it does not speak for the siblings.
	admin := f.unrelatedAdmin(t, first, mother, "mothers-admin")
	third := f.login(t, "third")
	f.connect(t, admin, mother, third, http.StatusAccepted, asChild)
	f.call(t, http.MethodPost, "/relationship-request/"+f.requests(t, third)[0].Id, third, http.StatusOK, nil, nil)
	require.ElementsMatch(t, []api.HealthVisibility{}, f.seenLevels(t, third, first))
	require.Len(t, f.requests(t, first), 1)
	require.Len(t, f.requests(t, invited), 1)
}

const raceStagger = 2 * time.Millisecond

// testHealthRaces runs record writes beside what takes the right to write away.
func testHealthRaces(t *testing.T, f *family) {
	f.consent(t, f.me)
	termId := f.term(t).Id
	fields := fmt.Sprintf(`{"term_id": %q, "certainty": "diagnosed", "visibility": "family"}`, termId)

	for round := range concurrentRounds {
		child := f.relative(t, f.me, fmt.Sprintf("race-%d", round), asChild)
		hidden := f.addRecord(t, f.me, child, recordFields(termId, api.Private))
		code := uuid.NewString()
		f.call(t, http.MethodPatch, fmt.Sprintf("/person/%d", child), f.me, http.StatusOK,
			map[string]any{keyInviteCode: code}, nil)
		claim := fmt.Sprintf(`{"person": {}, "invite_code": %q}`, code)
		share := fmt.Sprintf(`{"version": %d, "changes": {"visibility": "family"}}`, hidden.Version)
		relative := fmt.Sprintf(
			`{"type": "parent", "relationship": {}, "person": {"first_name": "p%d-%s", "last_name": "Test",
			"born": "1990-06-01", "mothers_first_name": "A", "mothers_last_name": "B", "limit": 1}}`, round, code)

		var claimed, written, shared, added int
		together(
			func() { claimed = f.status(t, http.MethodPatch, "/person/google/"+uuid.NewString(), 0, claim) },
			func() { written = f.status(t, http.MethodPost, recordsPath(child), f.me, fields) },
			func() { shared = f.status(t, http.MethodPatch, "/health-record/"+hidden.Id, f.me, share) },
			func() {
				added = f.status(t, http.MethodPost, fmt.Sprintf("/person_and_relationship/%d", child), f.me, relative)
			},
		)
		require.Equal(t, http.StatusOK, claimed)
		require.Contains(t, []int{http.StatusOK, http.StatusForbidden}, written)
		require.Contains(t, []int{http.StatusOK, http.StatusForbidden, http.StatusNotFound}, shared)
		require.Contains(t, []int{http.StatusOK, http.StatusForbidden}, added)

		records := f.records(t, child, child).Records
		want := 1
		if written == http.StatusOK {
			want++
		}
		require.Len(t, records, want)
		for i := range records {
			require.Equal(t, api.Private, records[i].Visibility, "round %d", round)
		}
	}

	for round := range concurrentRounds {
		f.consent(t, f.sibling)
		var withdrawn, written int
		together(
			func() {
				// Writing takes longer, so it gets a head start that grows with the rounds.
				time.Sleep(time.Duration(round) * raceStagger)
				withdrawn = f.status(t, http.MethodPatch, "/settings", f.sibling, `{"health_consent": false}`)
			},
			func() { written = f.status(t, http.MethodPost, recordsPath(f.sibling), f.sibling, fields) },
		)
		require.Equal(t, http.StatusOK, withdrawn)
		require.Contains(t, []int{http.StatusOK, http.StatusForbidden}, written)
		require.Empty(t, f.records(t, f.sibling, f.sibling).Records)
	}
}
