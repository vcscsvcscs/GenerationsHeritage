package memgraph

import (
	"slices"
	"testing"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/stretchr/testify/assert"
)

func TestCloseFamily(t *testing.T) {
	t.Parallel()

	const (
		me = iota + 1
		parent
		stepParent
		halfSibling
		grandparent
		uncle
		uncleWife
		cousin
		greatUncle
		greatUnclesChild
		spouse
		spousesParent
		sibling
		siblingsSpouse
		siblingsChild
		managedInLaw
		stepParentsChild
	)

	var relationships []any
	add := func(from int64, relation string, to int64) {
		relationships = append(relationships, dbtype.Relationship{StartId: from, EndId: to, Type: relation}) //nolint:staticcheck // as the queries return them
	}
	// The blood tree only has one direction of many links, so each is tried on its own.
	add(me, "Parent", parent)
	add(parent, "Spouse", stepParent)
	add(parent, "Child", halfSibling)
	add(parent, "Parent", grandparent)
	add(grandparent, "Child", uncle)
	add(uncle, "Spouse", uncleWife)
	add(uncle, "Child", cousin)
	add(grandparent, "Sibling", greatUncle)
	add(greatUncle, "Child", greatUnclesChild)
	add(me, "Spouse", spouse)
	add(spouse, "Parent", spousesParent)
	add(me, "Sibling", sibling)
	add(sibling, "Spouse", siblingsSpouse)
	add(siblingsChild, "Parent", sibling)
	add(stepParent, "Child", stepParentsChild)

	family := CloseFamily(me, relationships, []int64{managedInLaw})

	seen := []int64{}
	for id := range family {
		seen = append(seen, id)
	}
	slices.Sort(seen)
	assert.Equal(t, []int64{
		me, parent, halfSibling, grandparent, uncle, cousin, greatUncle, greatUnclesChild, spouse, sibling,
		siblingsChild, managedInLaw,
	}, seen)
}

func TestWithoutDetails(t *testing.T) {
	t.Parallel()

	stored := map[string]any{"notes": "secret", "lineage": "adoptive", "from": "2000-01-01", "verified": true}
	shown := withoutDetails(dbtype.Relationship{Props: stored})

	assert.Equal(t, map[string]any{"from": "2000-01-01", "verified": true, "restricted": true}, shown.Props)
	assert.Equal(t, "secret", stored["notes"])
}
