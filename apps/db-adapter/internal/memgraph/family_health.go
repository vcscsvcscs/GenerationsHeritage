package memgraph

import (
	"cmp"
	"context"
	"slices"
	"strings"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	openapi_types "github.com/oapi-codegen/runtime/types"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// Infections and medications say nothing about what runs in a family.
var familyHealthCategories = []any{
	string(api.Condition), string(api.Cancer), string(api.Allergy), string(api.MentalHealth),
}

// healthReader answers for one user and everyone in their family at once which records getHealthAccess lets them
// see, and has to agree with it: with get_relationship.cypher and get_close_family_member.cypher.
type healthReader struct {
	viewer *Viewer
	// direct are those the user has a relationship to, closeFamily those get_close_family_member.cypher returns.
	direct, closeFamily map[int64]bool
}

func newHealthReader(viewer *Viewer, relationships []any, alive map[int64]bool) *healthReader {
	// Only the directions the queries follow.
	parents, childrenOf := map[int64][]int64{}, map[int64][]int64{}
	siblings := map[int64][]int64{}
	reader := &healthReader{viewer: viewer, direct: map[int64]bool{}}
	spouses := []int64{}

	for _, raw := range relationships {
		r, ok := raw.(dbtype.Relationship)
		if !ok {
			continue
		}

		start, end := r.StartId, r.EndId //nolint:staticcheck // memgraph has no element ids
		kind := strings.ToLower(r.Type)
		if start == viewer.id {
			reader.direct[end] = true
			if kind == linkSpouse {
				spouses = append(spouses, end)
			}
		}
		switch kind {
		case linkParent:
			parents[start] = append(parents[start], end)
			childrenOf[end] = append(childrenOf[end], start)
		case linkSibling:
			siblings[start] = append(siblings[start], end)
		}
	}

	// The user and their ancestors, the siblings of those, and everyone who descends from any of them.
	roots := []int64{viewer.id}
	for ancestor := range reachable(parents, parents[viewer.id]) {
		if alive[ancestor] {
			roots = append(roots, ancestor)
		}
	}
	for _, id := range slices.Clone(roots) {
		for _, sibling := range siblings[id] {
			if alive[sibling] {
				roots = append(roots, sibling)
			}
		}
	}

	reader.closeFamily = reachable(childrenOf, roots)
	for _, spouse := range spouses {
		reader.closeFamily[spouse] = true
	}

	return reader
}

// visibilities returns those of the records of a person that the user may see.
func (h *healthReader) visibilities(id int64) []any {
	switch {
	case !h.viewer.CanSee(id):
		return nil
	case h.viewer.answersFor(id):
		return []any{string(api.Private), string(api.Close), string(api.Family)}
	case h.direct[id]:
		return []any{string(api.Close), string(api.Family)}
	case h.closeFamily[id]:
		return []any{string(api.Family)}
	default:
		return nil
	}
}

type relative struct {
	shown api.FamilyHealthPerson
	side  api.FamilySide
	degree
}

func relativeFromMap(props map[string]any) *relative {
	p := personFromMap(props)
	found := &relative{shown: api.FamilyHealthPerson{Id: int(p.id), FirstName: &p.firstName, LastName: &p.lastName}}
	if p.profilePicture != "" {
		found.shown.ProfilePicture = &p.profilePicture
	}
	if died, ok := props["died"].(string); ok {
		if date, err := time.Parse(time.DateOnly, died); err == nil {
			found.shown.Died = &openapi_types.Date{Time: date}
		}
	}

	return found
}

// GetFamilyHealth returns the *api.FamilyHealth of the user: the records of their biological relatives and their own
// that getHealthAccess lets them see.
func GetFamilyHealth(ctx context.Context, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		network, err := runSingle(ctx, tx, GetFamilyNetworkCypherQuery, map[string]any{paramPersonID: userId})
		if err != nil {
			return nil, err
		}

		relatives, wanted := relativesToRead(viewer, network)
		entries, termIds, err := readEntries(ctx, tx, relatives, wanted)
		if err != nil {
			return nil, err
		}

		terms, err := getTerms(ctx, tx, termIds)
		if err != nil {
			return nil, err
		}

		return &api.FamilyHealth{Groups: groupFamilyHealth(userId, entries, terms)}, nil
	}
}

// readEntries returns the entries by term, and the ids of these terms.
func readEntries(
	ctx context.Context, tx neo4j.ManagedTransaction, relatives map[int64]*relative, wanted []any,
) (entries map[string][]api.FamilyHealthEntry, termIds []any, err error) {
	result, err := tx.Run(ctx, GetFamilyHealthRecordsCypherQuery, map[string]any{
		"people": wanted, "categories": familyHealthCategories,
	})
	if err != nil {
		return nil, nil, err
	}

	records, err := result.Collect(ctx)
	if err != nil {
		return nil, nil, err
	}

	entries, termIds = map[string][]api.FamilyHealthEntry{}, []any{}
	for _, record := range records {
		row := record.AsMap()
		id, _ := row["person"].(int64)
		termId, _ := row[propTermID].(string)
		found := relatives[id]

		entry := api.FamilyHealthEntry{Person: found.shown, Up: found.up, Down: found.down, Side: found.side}
		if invalid := fromMap(map[string]any{
			"certainty": row["certainty"], propCauseOfDeath: row[propCauseOfDeath], "onset_age": row["onset_age"],
		}, &entry); invalid != nil {
			return nil, nil, invalid
		}

		if _, ok := entries[termId]; !ok {
			termIds = append(termIds, termId)
		}
		entries[termId] = append(entries[termId], entry)
	}

	return entries, termIds, nil
}

// relativesToRead returns the biological relatives of the viewer, and which of their records may be read.
func relativesToRead(
	viewer *Viewer, network *neo4j.Record,
) (relatives map[int64]*relative, wanted []any) {
	relationships := []any{}
	for _, links := range recordList(network, "relationships") {
		list, _ := links.([]any)
		relationships = append(relationships, list...)
	}

	people, alive, sexes := map[int64]*relative{}, map[int64]bool{}, map[int64]string{}
	for _, raw := range recordList(network, "people") {
		props, _ := raw.(map[string]any)
		found := relativeFromMap(props)
		id := int64(found.shown.Id)
		people[id], alive[id] = found, true
	}
	// Also of deleted parents: their side of the family is still theirs.
	for _, raw := range recordList(network, "sexes") {
		props, _ := raw.(map[string]any)
		id, _ := props["id"].(int64)
		sexes[id], _ = props["sex"].(string)
	}

	blood := bloodLinksOf(relationships)
	reader := newHealthReader(viewer, relationships, alive)
	side := blood.sides(viewer.id, sexes)

	relatives, wanted = map[int64]*relative{}, []any{}
	for id, d := range blood.relatives(viewer.id) {
		found, ok := people[id]
		if !ok {
			continue
		}

		if visibilities := reader.visibilities(id); visibilities != nil {
			found.degree, found.side = d, side(id, d)
			relatives[id] = found
			wanted = append(wanted, map[string]any{paramID: id, "visibilities": visibilities})
		}
	}

	return relatives, wanted
}

// compareOnset puts the earlier onset first, and records without one last.
func compareOnset(a, b *int) int {
	switch {
	case a == nil && b == nil:
		return 0
	case a == nil:
		return 1
	case b == nil:
		return -1
	default:
		return cmp.Compare(*a, *b)
	}
}

// groupFamilyHealth puts first what most relatives had, then what the closest ones had.
func groupFamilyHealth(
	userId int, entries map[string][]api.FamilyHealthEntry, terms map[string]api.ConditionTerm,
) []api.FamilyHealthGroup {
	type ranked struct {
		group              api.FamilyHealthGroup
		relatives, nearest int
	}

	groups := []ranked{}
	for termId, list := range entries {
		slices.SortStableFunc(list, func(a, b api.FamilyHealthEntry) int {
			return cmp.Or(cmp.Compare(a.Up+a.Down, b.Up+b.Down), cmp.Compare(a.Up, b.Up),
				cmp.Compare(a.Person.Id, b.Person.Id), compareOnset(a.OnsetAge, b.OnsetAge))
		})

		others, nearest := map[int]bool{}, 0
		for i := range list {
			if list[i].Person.Id == userId {
				continue
			}
			if len(others) == 0 {
				nearest = list[i].Up + list[i].Down
			}
			others[list[i].Person.Id] = true
		}

		groups = append(groups, ranked{
			group:     api.FamilyHealthGroup{Term: terms[termId], Entries: list},
			relatives: len(others), nearest: nearest,
		})
	}

	slices.SortFunc(groups, func(a, b ranked) int {
		return cmp.Or(cmp.Compare(b.relatives, a.relatives), cmp.Compare(a.nearest, b.nearest),
			cmp.Compare(a.group.Term.Id, b.group.Term.Id))
	})

	sorted := []api.FamilyHealthGroup{}
	for i := range groups {
		sorted = append(sorted, groups[i].group)
	}

	return sorted
}
