package memgraph

import (
	"strconv"
	"strings"
	"testing"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// familyOf builds relationships from links such as "1 parent 2", which says that 2 is the parent of 1.
// Both directions are stored unless the type ends with an exclamation mark.
func familyOf(t *testing.T, links ...string) []any {
	t.Helper()

	id := func(name string) int64 {
		value, err := strconv.ParseInt(name, 10, 64)
		require.NoError(t, err)

		return value
	}
	reverse := map[string]string{"parent": "Child", "child": "Parent", "sibling": "Sibling"}

	relationships := []any{}
	for _, link := range links {
		parts := strings.Fields(link)
		kind, oneWay := strings.CutSuffix(parts[1], "!")
		from, to := id(parts[0]), id(parts[2])
		relationships = append(relationships, dbtype.Relationship{
			StartId: from, EndId: to, Type: strings.ToUpper(kind[:1]) + kind[1:], //nolint:staticcheck // no element ids
		})
		if !oneWay {
			relationships = append(relationships, dbtype.Relationship{
				StartId: to, EndId: from, Type: reverse[kind], //nolint:staticcheck // no element ids
			})
		}
	}

	return relationships
}

func TestKinship(t *testing.T) {
	const (
		me     = 1
		mother = 2
		father = 3
		female = "female"
		male   = "male"
	)
	parents := []string{"1 parent 2", "1 parent 3"}
	// Deleted people are not told apart here: they are linked and have a sex like everyone else.
	sexes := map[int64]string{mother: female, father: male}

	type expected struct {
		side api.FamilySide
		degree
	}

	for _, test := range []struct {
		name  string
		links []string
		sexes map[int64]string
		want  map[int64]expected
		not   []int64
	}{
		{
			name:  "parents who are first cousins",
			links: append([]string{"2 parent 4", "3 parent 5", "4 parent 6", "5 parent 6"}, parents...),
			sexes: sexes,
			want: map[int64]expected{
				mother: {api.SideMaternal, degree{1, 0}},
				father: {api.SidePaternal, degree{1, 0}},
				4:      {api.SideMaternal, degree{2, 0}},
				5:      {api.SidePaternal, degree{2, 0}},
				6:      {api.SideBoth, degree{3, 0}},
			},
		},
		{
			name:  "two mothers",
			links: append([]string{"2 parent 4", "3 parent 4"}, parents...),
			sexes: map[int64]string{mother: female, father: female},
			want: map[int64]expected{
				mother: {api.SideMaternal, degree{1, 0}},
				4:      {api.SideMaternal, degree{2, 0}},
			},
		},
		{
			name:  "half siblings",
			links: append([]string{"4 parent 2", "5 parent 3", "4 sibling 1", "5 sibling 1"}, parents...),
			sexes: sexes,
			want: map[int64]expected{
				4: {api.SideOwn, degree{1, 1}},
				5: {api.SideOwn, degree{1, 1}},
			},
		},
		{
			name: "double cousins",
			links: append([]string{
				"2 parent 4", "5 parent 4", "3 parent 6", "7 parent 6", "8 parent 5", "8 parent 7",
			}, parents...),
			sexes: sexes,
			want: map[int64]expected{
				5: {api.SideMaternal, degree{2, 1}},
				7: {api.SidePaternal, degree{2, 1}},
				8: {api.SideBoth, degree{2, 2}},
			},
		},
		{
			name:  "a parent without a recorded sex",
			links: append([]string{"2 parent 4", "3 parent 5"}, parents...),
			sexes: map[int64]string{mother: female},
			want: map[int64]expected{
				4: {api.SideMaternal, degree{2, 0}},
				5: {api.SideUnknown, degree{2, 0}},
			},
		},
		{
			name:  "one way links",
			links: []string{"1 parent! 2", "3 child! 1", "2 parent! 4", "5 child! 3", "6 sibling! 1"},
			sexes: sexes,
			want: map[int64]expected{
				4: {api.SideMaternal, degree{2, 0}},
				5: {api.SidePaternal, degree{2, 0}},
				6: {api.SideOwn, degree{1, 1}},
			},
		},
		{
			name:  "cycles",
			links: []string{"1 parent 2", "2 parent 4", "4 parent 1", "5 parent 5", "5 parent 4", "4 parent 6"},
			sexes: sexes,
			want: map[int64]expected{
				me:     {api.SideOwn, degree{}},
				mother: {api.SideMaternal, degree{1, 0}},
				// A child of mine as well as a grandparent, and the closer one counts.
				4: {api.SideOwn, degree{0, 1}},
				5: {api.SideOwn, degree{0, 2}},
				6: {api.SideMaternal, degree{3, 0}},
			},
		},
		{
			name:  "step siblings who each have a parent",
			links: []string{"1 parent 2", "4 parent 5", "1 sibling 4"},
			sexes: sexes,
			want:  map[int64]expected{mother: {api.SideMaternal, degree{1, 0}}},
			not:   []int64{4, 5},
		},
	} {
		t.Run(test.name, func(t *testing.T) {
			links := bloodLinksOf(familyOf(t, test.links...))
			found, side := links.relatives(me), links.sides(me, test.sexes)

			for id, want := range test.want {
				require.Contains(t, found, id)
				require.Equal(t, want, expected{side(id, found[id]), found[id]}, "relative %d", id)
			}
			for _, id := range test.not {
				require.NotContains(t, found, id)
			}
		})
	}
}
