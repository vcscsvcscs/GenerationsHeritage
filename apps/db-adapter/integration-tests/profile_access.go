package integration_tests

import (
	"fmt"
	"net/http"
	"testing"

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
