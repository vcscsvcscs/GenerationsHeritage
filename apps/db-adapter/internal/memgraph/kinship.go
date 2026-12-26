package memgraph

import (
	"slices"
	"strings"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// degree says how two people are related: the generations from one up to their closest common ancestor, and from
// there down to the other.
type degree struct {
	up, down int
}

// bloodLinks are the parent links that pass on genes. Negative ids stand for parents nobody recorded.
type bloodLinks struct {
	parents, children map[int64][]int64
}

// bloodLinksOf leaves out parent links that are not biological. Sibling links are made whatever the lineage, so one
// only counts if no parent is recorded for both and one of them has no biological parent recorded: then it was entered
// by hand and the parents are just missing. Step siblings who each have their own parent are not blood relatives.
// Known limit: an automatic step sibling link can count once the shared step parent is hard deleted.
func bloodLinksOf(relationships []any) bloodLinks {
	type pair struct{ from, to int64 }
	recorded, excluded, siblings := map[pair]bool{}, map[pair]bool{}, map[pair]bool{}

	for _, raw := range relationships {
		r, ok := raw.(dbtype.Relationship)
		if !ok {
			continue
		}

		start, end := r.StartId, r.EndId //nolint:staticcheck // memgraph has no element ids
		childParent := pair{start, end}
		switch strings.ToLower(r.Type) {
		case linkChild:
			childParent = pair{end, start}
		case linkSibling:
			siblings[pair{min(start, end), max(start, end)}] = true

			continue
		case linkParent:
		default:
			continue
		}

		recorded[childParent] = true
		lineage, _ := r.Props[propLineage].(string)
		if lineage != "" && lineage != string(api.FamilyRelationshipLineageBiological) {
			excluded[childParent] = true
		}
	}

	links := bloodLinks{parents: map[int64][]int64{}, children: map[int64][]int64{}}
	add := func(child, parent int64) {
		links.parents[child] = append(links.parents[child], parent)
		links.children[parent] = append(links.children[parent], child)
	}

	recordedParents, hasBiological := map[int64][]int64{}, map[int64]bool{}
	for link := range recorded {
		recordedParents[link.from] = append(recordedParents[link.from], link.to)
		if !excluded[link] {
			add(link.from, link.to)
			hasBiological[link.from] = true
		}
	}

	unrecorded := int64(0)
	for sibling := range siblings {
		common := slices.ContainsFunc(recordedParents[sibling.from], func(parent int64) bool {
			return recorded[pair{sibling.to, parent}]
		})
		if !common && (!hasBiological[sibling.from] || !hasBiological[sibling.to]) {
			unrecorded--
			add(sibling.from, unrecorded)
			add(sibling.to, unrecorded)
		}
	}

	return links
}

// relatives returns everyone who is an ancestor or descendant of the person or shares an ancestor with them,
// the person included, with the degree through the closest common ancestor.
func (l bloodLinks) relatives(person int64) map[int64]degree {
	found := map[int64]degree{person: {}}
	levels := [][]int64{{person}}

	// Ancestors, generation by generation.
	for up, generation := 1, l.parents[person]; len(generation) > 0; up++ {
		next, level := []int64{}, []int64{}
		for _, id := range generation {
			if _, ok := found[id]; !ok {
				found[id] = degree{up: up}
				level = append(level, id)
				next = append(next, l.parents[id]...)
			}
		}
		levels = append(levels, level)
		generation = next
	}

	// Then down from all of these, closest first. Between equally close ones the lower ancestor wins.
	for total := 0; total < len(levels); total++ {
		for _, id := range levels[total] {
			from := found[id]
			if from.up+from.down != total {
				continue
			}

			for _, child := range l.children[id] {
				to := degree{up: from.up, down: from.down + 1}
				old, ok := found[child]
				switch {
				case !ok || old.up+old.down > total+1:
					if len(levels) == total+1 {
						levels = append(levels, nil)
					}
					levels[total+1] = append(levels[total+1], child)
					found[child] = to
				case old.up+old.down == total+1 && old.up > to.up:
					found[child] = to
				}
			}
		}
	}

	return found
}

// sides tells through which parents of the person the closest paths to each relative lead. It is unknown for a
// parent whose recorded sex says nothing about it.
func (l bloodLinks) sides(person int64, sexes map[int64]string) func(relative int64, d degree) api.FamilySide {
	type branch struct {
		relatives map[int64]degree
		side      api.FamilySide
	}

	branches := []branch{}
	for _, parent := range l.parents[person] {
		if parent < 0 {
			continue
		}

		side := api.SideUnknown
		switch sexes[parent] {
		case string(api.PersonPropertiesBiologicalSexFemale):
			side = api.SideMaternal
		case string(api.PersonPropertiesBiologicalSexMale):
			side = api.SidePaternal
		}
		branches = append(branches, branch{relatives: l.relatives(parent), side: side})
	}

	return func(relative int64, d degree) api.FamilySide {
		// The person, their descendants, siblings and descendants of siblings.
		if d.up == 0 || (d.up == 1 && d.down > 0) {
			return api.SideOwn
		}

		through := []api.FamilySide{}
		for _, b := range branches {
			if from, ok := b.relatives[relative]; ok && from.up+1 == d.up && from.down == d.down {
				through = append(through, b.side)
			}
		}

		switch distinct := slices.Compact(slices.Sorted(slices.Values(through))); len(distinct) {
		case 0:
			return api.SideUnknown
		case 1:
			return distinct[0]
		default:
			return api.SideBoth
		}
	}
}
