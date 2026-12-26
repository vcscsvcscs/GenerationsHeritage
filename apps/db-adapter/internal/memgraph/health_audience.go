package memgraph

import (
	"cmp"
	"context"
	"errors"
	"maps"
	"slices"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// How far down from an ancestor relatives are part of the family tree, as in visible_people.cypher.
const relativeDepth = 4

// GetHealthAudience returns the *api.HealthAudience of a person's records, for those who manage them.
// It returns ErrNotFound if the user cannot see the person, and ErrForbidden if they do not manage the records.
func GetHealthAudience(ctx context.Context, personId, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		access, err := getHealthAccess(ctx, tx, userId, personId)
		if errors.Is(err, ErrProfileNotVisible) {
			return nil, ErrNotFound
		} else if err != nil {
			return nil, err
		}

		if !access.manages {
			return nil, ErrForbidden
		}

		params := map[string]any{paramPersonID: personId}
		network, err := runSingle(ctx, tx, GetFamilyNetworkCypherQuery, params)
		if err != nil {
			return nil, err
		}

		record, err := runSingle(ctx, tx, GetAdminsWithLoginCypherQuery, params)
		if err != nil {
			return nil, err
		}
		admins := map[int64]person{}
		for _, raw := range recordList(record, "people") {
			props, _ := raw.(map[string]any)
			admin := personFromMap(props)
			admins[admin.id] = admin
		}

		relationships := []any{}
		for _, links := range recordList(network, "relationships") {
			list, _ := links.([]any)
			relationships = append(relationships, list...)
		}

		closeOnes, family := map[int64]person{}, map[int64]person{}
		audienceByKinship(int64(personId), relationships, recordList(network, "people"), admins, closeOnes, family)

		// Someone else managing the records means that the person has no login, so their admins see everything.
		if userId != personId {
			maps.Copy(closeOnes, admins)
			maps.Copy(family, admins)
		}

		return &api.HealthAudience{Close: audienceList(closeOnes), Family: audienceList(family)}, nil
	}
}

func audienceList(people map[int64]person) []api.EventPerson {
	sorted := []person{}
	for _, p := range people {
		sorted = append(sorted, p)
	}
	slices.SortFunc(sorted, func(a, b person) int {
		return cmp.Or(cmp.Compare(a.firstName, b.firstName), cmp.Compare(a.lastName, b.lastName), cmp.Compare(a.id, b.id))
	})

	list := []api.EventPerson{}
	for i := range sorted {
		list = append(list, sorted[i].toAPI())
	}

	return list
}

// kinship answers for everyone at once what getHealthAccess asks about one viewer, and has to agree with it: with
// visible_people.cypher and get_close_family_member.cypher. Relationships of deleted people still connect others.
type kinship struct {
	links familyLinks
	// alive are those who are not deleted.
	alive  map[int64]person
	person int64
}

func (k *kinship) ancestors(id int64) map[int64]bool {
	found := reachable(k.links.parents, k.links.parents[id])
	for ancestor := range found {
		if _, ok := k.alive[ancestor]; !ok {
			delete(found, ancestor)
		}
	}

	return found
}

// direct are the parents, children, siblings and spouses of the person.
func (k *kinship) direct() map[int64]bool {
	direct := map[int64]bool{}
	for _, kind := range []map[int64][]int64{k.links.parents, k.links.children, k.links.siblings, k.links.spouses} {
		for _, id := range kind[k.person] {
			direct[id] = true
		}
	}

	return direct
}

// closeFamily are the blood relatives and spouses of the person.
func (k *kinship) closeFamily() map[int64]bool {
	// Blood relatives descend from the person, their ancestors, or a sibling of one of these.
	own := k.ancestors(k.person)
	own[k.person] = true

	roots := []int64{}
	for id := range own {
		roots = append(roots, id)
		for _, sibling := range k.links.siblings[id] {
			if _, ok := k.alive[sibling]; ok {
				roots = append(roots, sibling)
			}
		}
	}

	family := reachable(k.links.children, roots)
	for _, spouse := range k.links.spouses[k.person] {
		family[spouse] = true
	}

	return family
}

// shownTo returns whether the family tree of a viewer shows the person.
func (k *kinship) shownTo() func(viewer int64) bool {
	// It does if one of the viewer's ancestors is among these.
	near := map[int64]bool{}
	for _, id := range append(slices.Clone(k.links.spouses[k.person]), k.person) {
		if _, ok := k.alive[id]; !ok {
			continue
		}
		generation := k.links.parents[id]
		for range relativeDepth {
			next := []int64{}
			for _, ancestor := range generation {
				near[ancestor] = true
				next = append(next, k.links.parents[ancestor]...)
			}
			generation = next
		}
	}
	for id := range k.direct() {
		near[id] = true
	}

	above := reachable(k.links.parents, k.links.parents[k.person])

	return func(viewer int64) bool {
		if above[viewer] {
			return true
		}

		for ancestor := range k.ancestors(viewer) {
			if ancestor == k.person || near[ancestor] {
				return true
			}
		}

		return false
	}
}

// audienceByKinship adds those with a login who are let in because of how they are related. people are those of the
// network who are not deleted. An admin of the person sees their profile without being in the same tree.
func audienceByKinship(
	personId int64, relationships, people []any, admins, closeOnes, family map[int64]person,
) {
	k := &kinship{links: linksOf(relationships), alive: map[int64]person{}, person: personId}
	// Access reads these from the viewer's side.
	k.links.siblings, k.links.spouses = bothWays(k.links.siblings), bothWays(k.links.spouses)
	for _, raw := range people {
		props, _ := raw.(map[string]any)
		p := personFromMap(props)
		k.alive[p.id] = p
	}

	direct, related, shown := k.direct(), k.closeFamily(), k.shownTo()
	for id, p := range k.alive {
		switch {
		case id == personId || !p.hasLogin:
		case direct[id]:
			closeOnes[id], family[id] = p, p
		case related[id]:
			if _, isAdmin := admins[id]; isAdmin || shown(id) {
				family[id] = p
			}
		}
	}
}

func bothWays(links map[int64][]int64) map[int64][]int64 {
	both := map[int64][]int64{}
	for from, list := range links {
		for _, to := range list {
			both[from] = append(both[from], to)
			both[to] = append(both[to], from)
		}
	}

	return both
}
