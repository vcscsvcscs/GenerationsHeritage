package integration_tests

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func (f *family) profile(t *testing.T, userId, personId int) api.Person {
	t.Helper()

	var person api.Person
	f.call(t, http.MethodGet, fmt.Sprintf("/person/%d", personId), userId, http.StatusOK, nil, &person)

	return person
}

// testProfileAccess checks that only close family gets more than the base profile.
func testProfileAccess(t *testing.T, f *family) {
	parent := f.login(t, "access-parent")
	child := f.login(t, "access-child")
	other := f.login(t, "access-other-child")
	inLaw := f.login(t, "access-in-law")
	f.relate(t, child, parent, "parent")
	f.relate(t, other, parent, "parent")
	f.relate(t, other, inLaw, "spouse")

	for _, pair := range [][2]int{{child, parent}, {parent, child}, {child, other}, {inLaw, other}, {other, inLaw}} {
		person := f.profile(t, pair[0], pair[1])
		require.Nil(t, person.Restricted)
		require.NotNil(t, person.Props.Email)
	}

	person := f.profile(t, child, inLaw)
	require.NotNil(t, person.Restricted)
	require.True(t, *person.Restricted)
	require.Equal(t, "access-in-law", *person.Props.FirstName)
	require.Nil(t, person.Props.Email)
	require.Nil(t, person.Props.MothersFirstName)
}

// add creates a relative of personId, managed by userId, who has to manage personId too.
func (f *family) add(t *testing.T, userId, personId int, relation string) int {
	t.Helper()

	name := "access-" + uuid.NewString()
	body := f.post(t, f.url("/person_and_relationship/%d", personId), userId, map[string]any{
		keyPerson: personPayload(name), keyType: relation, keyRelationship: map[string]any{keyVerified: true},
	})

	return int(body["person"].(map[string]any)["Id"].(float64))
}

// testDistantProfileAccess checks who counts as close family further out in the tree.
func testDistantProfileAccess(t *testing.T, f *family) {
	root := f.login(t, "access-root")
	grandparent := f.add(t, root, root, "child")
	greatUncle := f.add(t, root, root, "child")
	parent := f.add(t, root, grandparent, "child")
	uncle := f.add(t, root, grandparent, "child")
	uncleWife := f.add(t, root, uncle, "spouse")
	cousin := f.add(t, root, uncle, "child")
	me := f.add(t, root, parent, "child")
	stepParent := f.add(t, root, parent, "spouse")
	halfSibling := f.add(t, root, parent, "child")

	manager := f.login(t, "access-manager")
	f.relate(t, root, manager, "spouse")
	f.post(t, f.url("/admin/%d/%d", uncleWife, manager), root, nil)

	for name, check := range map[string]struct {
		viewer, person int
		restricted     bool
	}{
		"half sibling":         {me, halfSibling, false},
		"cousin":               {me, cousin, false},
		"great uncle":          {me, greatUncle, false},
		"step parent":          {me, stepParent, true},
		"uncle's wife":         {me, uncleWife, true},
		"manager of an in-law": {manager, uncleWife, false},
	} {
		t.Run(name, func(t *testing.T) {
			person := f.profile(t, check.viewer, check.person)
			require.Equal(t, check.restricted, person.Restricted != nil && *person.Restricted)
			require.Equal(t, check.restricted, person.Props.Email == nil)
		})
	}

	stranger := f.login(t, "access-stranger")
	f.call(t, http.MethodGet, fmt.Sprintf("/person/%d", me), stranger, http.StatusUnauthorized, nil, nil)
}
