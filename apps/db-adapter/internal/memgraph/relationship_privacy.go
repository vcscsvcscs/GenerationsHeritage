package memgraph

import (
	"context"
	"errors"
	"maps"
	"slices"
	"strings"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
)

const (
	propLineage    = "lineage"
	propNotes      = "notes"
	propRestricted = "restricted"
)

// The types of the family links, in lower case.
const (
	linkParent  = "parent"
	linkChild   = "child"
	linkSibling = "sibling"
	linkSpouse  = "spouse"
)

// familyLinks maps people to those they have a relationship of a kind to.
type familyLinks struct {
	parents, children, siblings, spouses map[int64][]int64
}

func linksOf(relationships []any) familyLinks {
	links := familyLinks{
		parents: map[int64][]int64{}, children: map[int64][]int64{},
		siblings: map[int64][]int64{}, spouses: map[int64][]int64{},
	}

	for _, raw := range relationships {
		r, ok := raw.(dbtype.Relationship)
		if !ok {
			continue
		}

		start, end := r.StartId, r.EndId //nolint:staticcheck // memgraph has no element ids
		switch strings.ToLower(r.Type) {
		case linkParent:
			links.parents[start] = append(links.parents[start], end)
			links.children[end] = append(links.children[end], start)
		case linkChild:
			links.children[start] = append(links.children[start], end)
			links.parents[end] = append(links.parents[end], start)
		case linkSibling:
			links.siblings[start] = append(links.siblings[start], end)
		case linkSpouse:
			links.spouses[start] = append(links.spouses[start], end)
		}
	}

	return links
}

// CloseFamily returns whom the user gets the detailed profile of: themselves, blood relatives, their spouse and the
// profiles they manage. It works from relationships that were read already, and has to agree with
// get_close_family_member.cypher. A chain of links that leaves the people who were read is not found, which makes it
// hide more, never less.
func CloseFamily(userId int64, relationships []any, managed []int64) map[int64]bool {
	links := linksOf(relationships)
	parents, children, siblings, spouses := links.parents, links.children, links.siblings, links.spouses

	// Up to the ancestors, sideways to their siblings, then down to everyone who descends from any of those.
	roots := reachable(parents, []int64{userId})
	for id := range maps.Clone(roots) {
		for _, sibling := range siblings[id] {
			roots[sibling] = true
		}
	}

	from := []int64{}
	for id := range roots {
		from = append(from, id)
	}

	family := reachable(children, from)
	for _, id := range append(spouses[userId], managed...) {
		family[id] = true
	}

	return family
}

// reachable returns the starting people and everyone the links lead to from them.
func reachable(links map[int64][]int64, from []int64) map[int64]bool {
	found := map[int64]bool{}
	// The queue is changed, and what was passed may be one of the lists of the links.
	for queue := slices.Clone(from); len(queue) > 0; {
		id := queue[len(queue)-1]
		queue = queue[:len(queue)-1]
		if !found[id] {
			found[id] = true
			queue = append(queue, links[id]...)
		}
	}

	return found
}

// withoutDetails leaves out what only those may read who see the profile of both people.
func withoutDetails(r dbtype.Relationship) dbtype.Relationship { //nolint:gocritic // a copy is returned
	props := maps.Clone(r.Props)
	if props == nil {
		props = map[string]any{}
	}
	delete(props, propNotes)
	delete(props, propLineage)
	props[propRestricted] = true
	r.Props = props

	return r
}

// managingViewer is a Viewer that only knows whom the user manages. Unlike getViewer it does not have to walk the
// whole family, which takes seconds in a large one.
func managingViewer(ctx context.Context, tx neo4j.ManagedTransaction, userId int) (*Viewer, error) {
	record, err := runSingle(ctx, tx, GetManagedProfilesCypherQuery, map[string]any{"id": userId})
	if err != nil {
		return nil, err
	}

	viewer := &Viewer{id: int64(userId), managed: map[int64]bool{}}
	for _, raw := range recordList(record, "managed") {
		profile, _ := raw.(map[string]any)
		if id, ok := profile["id"].(int64); ok {
			hasLogin, _ := profile["has_login"].(bool)
			viewer.managed[id] = hasLogin
		}
	}

	return viewer, nil
}

// HideTreeDetails removes, in place, the details of the relationships the user may not read.
func HideTreeDetails(ctx context.Context, userId int, relationships []any) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := managingViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		family := CloseFamily(viewer.id, relationships, slices.Collect(maps.Keys(viewer.managed)))
		for i := range relationships {
			r, ok := relationships[i].(dbtype.Relationship)
			if ok && (!family[r.StartId] || !family[r.EndId]) { //nolint:staticcheck // memgraph has no element ids
				relationships[i] = withoutDetails(r)
			}
		}

		return nil, nil
	}
}

// HideRelationshipDetails is HideTreeDetails for a single relationship, asking about its two people only.
func HideRelationshipDetails(ctx context.Context, userId int, result any) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := managingViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		list := []any{result}
		if err := viewer.hideDetails(ctx, tx, list); err != nil {
			return nil, err
		}

		return list[0], nil
	}
}

// seesDetails reports whether the user gets the detailed profile of the person.
func (v *Viewer) seesDetails(ctx context.Context, tx neo4j.ManagedTransaction, id int64) (bool, error) {
	if v.manages(id) {
		return true, nil
	}

	_, err := GetCloseFamilyMember(ctx, int(v.id), int(id))(tx)
	if errors.Is(err, ErrNotFound) {
		return false, nil
	}

	return err == nil, err
}

func (v *Viewer) hideDetails(ctx context.Context, tx neo4j.ManagedTransaction, relationships []any) error {
	known := map[int64]bool{}

	for i := range relationships {
		r, ok := relationships[i].(dbtype.Relationship)
		if !ok {
			continue
		}

		for _, id := range []int64{r.StartId, r.EndId} { //nolint:staticcheck // memgraph has no element ids
			seen, cached := known[id]
			if !cached {
				var err error
				if seen, err = v.seesDetails(ctx, tx, id); err != nil {
					return err
				}
				known[id] = seen
			}

			if !seen {
				relationships[i] = withoutDetails(r) //nolint:gosec // i is in range

				break
			}
		}
	}

	return nil
}
