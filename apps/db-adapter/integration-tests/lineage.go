package integration_tests

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

var treePaths = []string{"/family-tree", "/family-tree-with-spouses"}

const (
	keyLineage = "lineage"
	keyNotes   = "notes"
	secretNote = "secret"
	adoptive   = "adoptive"
)

type storedLink struct {
	Props          map[string]any
	Type           string
	StartId, EndId int
}

func (f *family) link(t *testing.T, userId, id1, id2 int) storedLink {
	t.Helper()

	var link storedLink
	f.call(t, http.MethodGet, fmt.Sprintf("/relationship/%d/%d", id1, id2), userId, http.StatusOK, nil, &link)

	return link
}

// patchLink changes a relationship and returns what the answer shows of it.
func (f *family) patchLink(t *testing.T, userId, id1, id2, wantStatus int, props map[string]any) []storedLink {
	t.Helper()

	return f.links(t, http.MethodPatch, f.url("/relationship/%d/%d", id1, id2), userId, wantStatus,
		map[string]any{keyRelationship: props})
}

// links sends a request that is answered with a list of relationships when it succeeds.
func (f *family) links(t *testing.T, method, url string, userId, wantStatus int, payload any) []storedLink {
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
	require.Equal(t, wantStatus, resp.StatusCode)

	var links []storedLink
	if wantStatus == http.StatusOK {
		require.NoError(t, json.NewDecoder(resp.Body).Decode(&links))
	}

	return links
}

// testLineage checks that both directions of a parent link agree and that other links have no lineage.
func testLineage(t *testing.T, f *family) {
	refused := func(relation, lineage string) {
		t.Helper()

		status := f.send(t, http.MethodPost, f.url("/person_and_relationship/%d", f.me), f.me, map[string]any{
			keyPerson: personPayload("lineage-" + relation), keyType: relation,
			keyRelationship: map[string]any{keyLineage: lineage},
		})
		require.Equal(t, http.StatusBadRequest, status)
	}
	refused("sibling", adoptive)
	refused("spouse", "biological")
	refused("child", "foster")

	for _, relation := range []string{"child", "parent"} {
		body := f.post(t, f.url("/person_and_relationship/%d", f.me), f.me, map[string]any{
			keyPerson: personPayload("lineage-" + relation), keyType: relation,
			keyRelationship: map[string]any{keyLineage: adoptive, "restricted": true},
		})
		other := int(body["person"].(map[string]any)["Id"].(float64))
		for _, link := range []storedLink{f.link(t, f.me, f.me, other), f.link(t, f.me, other, f.me)} {
			require.Equal(t, adoptive, link.Props[keyLineage])
			require.NotContains(t, link.Props, "restricted")
		}

		changed := f.patchLink(t, f.me, other, f.me, http.StatusOK, map[string]any{keyLineage: "step"})
		require.Equal(t, "step", changed[0].Props[keyLineage])
		require.Equal(t, "step", f.link(t, f.me, f.me, other).Props[keyLineage])
		require.Equal(t, "step", f.link(t, f.me, other, f.me).Props[keyLineage])

		f.patchLink(t, f.me, other, f.me, http.StatusBadRequest, map[string]any{keyLineage: "foster"})
		f.patchLink(t, f.outsider, other, f.me, http.StatusUnauthorized, map[string]any{keyLineage: "unknown"})
	}

	f.patchLink(t, f.me, f.me, f.partner, http.StatusBadRequest, map[string]any{keyLineage: adoptive, keyNotes: "x"})
	require.NotContains(t, f.link(t, f.me, f.me, f.partner).Props, keyNotes, "nothing of a refused change is kept")

	testRequestedLineage(t, f)
}

func testRequestedLineage(t *testing.T, f *family) {
	ask := func(relation, lineage string, want int) {
		t.Helper()

		require.Equal(t, want, f.send(t, http.MethodPost, f.url("/relationship"), f.outsider, map[string]any{
			"id1": f.outsider, "id2": f.me, keyType: relation,
			keyRelationship: map[string]any{keyLineage: lineage, keyNotes: "from the registry"},
		}))
	}
	ask("sibling", adoptive, http.StatusBadRequest)
	ask("spouse", adoptive, http.StatusBadRequest)
	ask("parent", "foster", http.StatusBadRequest)
	ask("parent", adoptive, http.StatusAccepted)

	received := f.requests(t, f.me)
	require.Len(t, received, 1)
	require.Equal(t, api.FamilyRelationshipLineageAdoptive, *received[0].Relationship.Lineage)
	f.call(t, http.MethodPost, "/relationship-request/"+received[0].Id, f.me, http.StatusOK, nil, nil)

	for _, link := range []storedLink{f.link(t, f.me, f.me, f.outsider), f.link(t, f.me, f.outsider, f.me)} {
		require.Equal(t, adoptive, link.Props[keyLineage])
		require.Equal(t, "from the registry", link.Props[keyNotes])
	}

	var export api.AccountExport
	f.call(t, http.MethodGet, "/account/export", f.me, http.StatusOK, nil, &export)
	found := 0
	for _, relationship := range export.Relationships {
		if relationship[keyLineage] == adoptive && relationship[keyNotes] == "from the registry" {
			found++
		}
	}
	require.Equal(t, 1, found)
}

func (f *family) tree(t *testing.T, path string, userId int) []storedLink {
	t.Helper()

	var tree struct{ Relationships []storedLink }
	f.call(t, http.MethodGet, path, userId, http.StatusOK, nil, &tree)

	return tree.Relationships
}

// testRelationshipDetails checks that in-laws see that people are related, but not the notes or the lineage.
func testRelationshipDetails(t *testing.T, f *family) {
	root := f.login(t, "details-root")
	grandparent := f.add(t, root, root, "child")
	parent := f.add(t, root, grandparent, "child")
	uncle := f.add(t, root, grandparent, "child")
	cousin := f.add(t, root, uncle, "child")
	me := f.add(t, root, parent, "child")
	halfSibling := f.add(t, root, parent, "child")
	stepParent := f.add(t, root, parent, "spouse")
	uncleWife := f.add(t, root, uncle, "spouse")

	// An in-law with a login, married to me.
	inLaw := f.login(t, "details-in-law")
	f.connect(t, root, me, inLaw, http.StatusAccepted, "spouse")
	f.call(t, http.MethodPost, "/relationship-request/"+f.requests(t, inLaw)[0].Id, inLaw, http.StatusOK, nil, nil)

	// Married to the root, and so an in-law of everyone else.
	manager := f.login(t, "details-manager")
	f.relate(t, root, manager, "spouse")

	secret := map[string]any{keyNotes: secretNote, keyLineage: adoptive, keyFrom: "2001-02-03"}
	// The other fields are stored for each direction on its own.
	f.patchLink(t, root, parent, me, http.StatusOK, secret)
	f.patchLink(t, root, me, parent, http.StatusOK, secret)
	f.patchLink(t, root, uncle, uncleWife, http.StatusOK, map[string]any{keyNotes: secretNote})

	// Whether the viewer may read the details of the link between parent and me.
	check := func(viewer int, allowed bool) {
		t.Helper()

		links := []storedLink{f.link(t, viewer, parent, me), f.link(t, viewer, me, parent)}
		for _, path := range treePaths {
			for _, link := range f.tree(t, path, viewer) {
				if (link.StartId == parent && link.EndId == me) || (link.StartId == me && link.EndId == parent) {
					links = append(links, link)
				}
			}
		}

		for _, link := range links {
			require.Equal(t, "2001-02-03", link.Props[keyFrom])
			require.Contains(t, link.Props, keyVerified)
			if allowed {
				require.Equal(t, adoptive, link.Props[keyLineage])
				require.NotContains(t, link.Props, "restricted")
			} else {
				require.NotContains(t, link.Props, keyLineage)
				require.NotContains(t, link.Props, keyNotes)
				require.Equal(t, true, link.Props["restricted"])
			}
		}
	}

	for _, viewer := range []int{me, root, parent, cousin, halfSibling} {
		check(viewer, true)
	}
	for _, viewer := range []int{inLaw, stepParent} {
		check(viewer, false)
	}

	admin := func(method string, person, admin int) {
		t.Helper()
		f.call(t, method, fmt.Sprintf("/admin/%d/%d", person, admin), root, http.StatusOK, nil, nil)
	}
	admin(http.MethodPost, me, manager)
	check(manager, false) // admin of the child only
	admin(http.MethodPost, parent, manager)
	check(manager, true)
	admin(http.MethodDelete, me, manager)
	admin(http.MethodDelete, parent, manager)

	testHiddenDetailsSurvive(t, f, &detailsFamily{
		root: root, me: me, parent: parent, halfSibling: halfSibling, uncle: uncle, uncleWife: uncleWife, inLaw: inLaw,
		manager: manager,
	})

	for _, path := range treePaths {
		for _, link := range f.tree(t, path, inLaw) {
			require.NotContains(t, link.Props, keyLineage, path)
			if link.Type == "Parent" || link.Type == "Child" {
				require.NotContains(t, link.Props, keyNotes, path)
			}
		}
	}

	compareWithProfiles(t, f, []int{me, parent, uncleWife, stepParent, cousin})
}

type detailsFamily struct {
	root, me, parent, halfSibling, uncle, uncleWife, inLaw, manager int
}

func testHiddenDetailsSurvive(t *testing.T, f *family, d *detailsFamily) {
	t.Helper()

	admin := func(person, admin int) {
		t.Helper()
		f.call(t, http.MethodPost, fmt.Sprintf("/admin/%d/%d", person, admin), d.root, http.StatusOK, nil, nil)
	}
	// Saving without the hidden values keeps them, and the answer does not give them away.
	admin(d.uncleWife, d.manager)
	changed := f.patchLink(t, d.manager, d.uncle, d.uncleWife, http.StatusOK, map[string]any{keyFrom: "1999-01-01"})
	require.NotContains(t, changed[0].Props, keyNotes)
	require.Equal(t, secretNote, f.link(t, d.root, d.uncle, d.uncleWife).Props[keyNotes])
	f.patchLink(t, d.inLaw, d.uncle, d.uncleWife, http.StatusUnauthorized, map[string]any{keyNotes: "x"})

	// Whoever does not see the details may not overwrite them, not even with something empty.
	for _, props := range []map[string]any{{keyNotes: "x"}, {keyNotes: ""}, {keyNotes: "x", keyFrom: "1980-01-01"}} {
		f.patchLink(t, d.manager, d.uncle, d.uncleWife, http.StatusForbidden, props)
	}
	unchanged := f.link(t, d.root, d.uncle, d.uncleWife)
	require.Equal(t, secretNote, unchanged.Props[keyNotes])
	require.Equal(t, "1999-01-01", unchanged.Props[keyFrom], "nothing of a refused change is kept")

	// Creating a relationship that exists already returns it, and the sibling links, as far as the user may read them.
	f.patchLink(t, d.root, d.me, d.halfSibling, http.StatusOK, map[string]any{keyNotes: secretNote})
	// Managing only one of the two is not enough for the lineage either.
	admin(d.me, d.manager)
	f.patchLink(t, d.manager, d.parent, d.me, http.StatusForbidden, map[string]any{keyLineage: "unknown"})
	require.Equal(t, adoptive, f.link(t, d.root, d.me, d.parent).Props[keyLineage])
	admin(d.parent, d.manager)
	again := f.links(t, http.MethodPost, f.url("/relationship"), d.manager, http.StatusOK, map[string]any{
		"id1": d.parent, "id2": d.me, keyType: "child", keyRelationship: map[string]any{},
	})
	siblings := 0
	for _, link := range again {
		if link.Type == "Sibling" {
			siblings++
			require.NotContains(t, link.Props, keyNotes)
		} else {
			require.Equal(t, adoptive, link.Props[keyLineage])
		}
	}
	require.Positive(t, siblings)
}

// compareWithProfiles checks that the trees hide exactly what the profile rule says.
func compareWithProfiles(t *testing.T, f *family, viewers []int) {
	t.Helper()

	for _, viewer := range viewers {
		restricted := map[int]bool{}
		detailed := func(id int) bool {
			if _, ok := restricted[id]; !ok {
				person := f.profile(t, viewer, id)
				restricted[id] = person.Restricted != nil && *person.Restricted
			}

			return !restricted[id]
		}

		for _, path := range treePaths {
			for _, link := range f.tree(t, path, viewer) {
				require.Equal(t, detailed(link.StartId) && detailed(link.EndId), link.Props["restricted"] != true,
					"%s: viewer %d, link %d-%d", path, viewer, link.StartId, link.EndId)
			}
		}
	}
}
