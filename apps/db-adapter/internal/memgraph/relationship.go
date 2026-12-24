package memgraph

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func GetRelationship(ctx context.Context, id1, id2 int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, GetRelationshipCypherQuery, map[string]any{
			"id1": id1,
			"id2": id2,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		relationshipsRaw, ok := record.Get("relationship")
		if !ok {
			return nil, fmt.Errorf("no relationships found")
		}

		return relationshipsRaw, nil
	}
}

func DeleteRelationship(ctx context.Context, id1, id2 int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, DeleteRelationshipCypherQuery, map[string]any{
			"id1": id1,
			"id2": id2,
		})
		if err != nil {
			return nil, err
		}

		return !result.Peek(ctx), nil
	}
}

func UpdateRelationship(
	ctx context.Context, id1, id2 int, relationship api.FamilyRelationship,
) neo4j.ManagedTransactionWork {
	convertedRelationship := StructToMap(relationship)
	delete(convertedRelationship, propLineage)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if relationship.Lineage != nil {
			if err := setLineage(ctx, tx, id1, id2, string(*relationship.Lineage)); err != nil {
				return nil, err
			}
		}

		result, err := tx.Run(ctx, UpdateRelationshipCypherQuery, map[string]any{
			"id1":          id1,
			"id2":          id2,
			"relationship": convertedRelationship,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		relationshipRaw, ok := record.Get("relationship")
		if !ok {
			return nil, fmt.Errorf("no relationships found")
		}

		return relationshipRaw, nil
	}
}

// UpdateRelationshipAs is UpdateRelationship for a user. Notes and lineage can only be changed by those who may read
// them, otherwise ErrForbidden is returned. The answer shows as much as the user may read.
func UpdateRelationshipAs(
	ctx context.Context, userId, id1, id2 int, relationship api.FamilyRelationship,
) neo4j.ManagedTransactionWork {
	update := UpdateRelationship(ctx, id1, id2, relationship)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := managingViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		seesBoth := true
		for _, id := range []int{id1, id2} {
			seen, seeErr := viewer.seesDetails(ctx, tx, int64(id))
			if seeErr != nil {
				return nil, seeErr
			}
			seesBoth = seesBoth && seen
		}

		if !seesBoth && (relationship.Notes != nil || relationship.Lineage != nil) {
			return nil, ErrForbidden
		}

		result, err := update(tx)
		if err != nil || seesBoth {
			return result, err
		}

		// Every relationship changed is between these two.
		relationships, _ := result.([]any)
		for i := range relationships {
			if r, ok := relationships[i].(dbtype.Relationship); ok {
				relationships[i] = withoutDetails(r)
			}
		}

		return relationships, nil
	}
}

// setLineage writes the lineage to both directions of a link, which always have to agree.
func setLineage(ctx context.Context, tx neo4j.ManagedTransaction, id1, id2 int, lineage string) error {
	record, err := runSingle(ctx, tx, SetRelationshipLineageCypherQuery, map[string]any{
		"id1": id1, "id2": id2, "lineage": lineage,
	})
	if err != nil {
		return err
	}

	if links, _ := record.Get("links"); links == int64(0) {
		return &InvalidError{Err: errors.New("only parent and child links have a lineage")}
	}

	return nil
}

// CreateChildParentRelationship links the child to the parent and to the other children of the parent. Siblings who
// both have a login are only linked right away if the other one is among agreed, otherwise they are asked.
func CreateChildParentRelationship(
	ctx context.Context, childId, parentId int, relationship api.FamilyRelationship, agreed ...int,
) neo4j.ManagedTransactionWork {
	convertedRelationship := StructToMap(relationship)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, CreateChildParentRelationshipCypherQuery, map[string]any{
			"childId":            childId,
			"parentId":           parentId,
			"childRelationship":  convertedRelationship,
			"parentRelationship": convertedRelationship,
		})
		if err != nil {
			return nil, err
		}

		siblingResult, err := tx.Run(ctx, CreateSiblingRelationshipsBasedOnParentCypherQuery, map[string]any{
			"childId":  childId,
			"parentId": parentId,
		})
		if err != nil {
			return nil, err
		}

		relationship, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		relationshipsRaw, ok := relationship.Get("relationships")
		if !ok {
			return nil, err
		}

		relationships, rok := relationshipsRaw.([]any)
		if !rok {
			return nil, err
		}

		siblingRecord, err := siblingResult.Single(ctx)
		if err == nil {
			siblingRelationship, ok := siblingRecord.Get("relationships")
			if ok {
				siblings, ok := siblingRelationship.([]any)
				if ok {
					relationships = append(relationships, siblings...)
				}
			}
		}

		asked, err := linkSiblingsWithLogin(ctx, tx, childId, parentId, agreed)

		return append(relationships, asked...), err
	}
}

// linkSiblingsWithLogin returns the links it made. The child agreed to the parent already.
func linkSiblingsWithLogin(
	ctx context.Context, tx neo4j.ManagedTransaction, childId, parentId int, agreed []int,
) ([]any, error) {
	record, err := runSingle(ctx, tx, GetSiblingsWithLoginByParentCypherQuery, map[string]any{
		"childId": childId, "parentId": parentId,
	})
	if err != nil {
		return nil, err
	}

	links := []any{}
	for _, raw := range recordList(record, "siblings") {
		id, _ := raw.(int64)
		sibling := int(id)

		related, err := lockPeople(ctx, tx, childId, sibling)
		if err != nil {
			return nil, err
		}

		// An open or declined request stays as it is.
		requests, err := requestsOf(ctx, tx, []any{int64(childId)})
		if err != nil {
			return nil, err
		}
		if related || slices.ContainsFunc(requests, func(r relationshipRequest) bool {
			return r.Id1 == sibling || r.Id2 == sibling
		}) {
			continue
		}

		added := &NewRelationship{Id1: childId, Id2: sibling, Type: api.RelationshipTypeSibling}
		if !slices.Contains(agreed, sibling) {
			if failed := storeRequest(ctx, tx, added, []any{id}, int64(childId)); failed != nil {
				return nil, failed
			}

			continue
		}

		created, err := CreateSiblingRelationship(ctx, childId, sibling, added.Props)(tx)
		if err != nil {
			return nil, err
		}
		relationships, _ := created.([]any)
		links = append(links, relationships...)
	}

	return links, nil
}

func CreateSiblingRelationship( //nolint:dupl // this is not worth fixing
	ctx context.Context, siblingId1, siblingId2 int, relationship api.FamilyRelationship,
) neo4j.ManagedTransactionWork {
	convertedRelationship := StructToMap(relationship)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, CreateSiblingRelationshipCypherQuery, map[string]any{
			"id1":           siblingId1,
			"id2":           siblingId2,
			"Relationship1": convertedRelationship,
			"Relationship2": convertedRelationship,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		relationshipsRaw, ok := record.Get("relationships")
		if !ok {
			return nil, fmt.Errorf("no relationships found")
		}

		return relationshipsRaw, nil
	}
}

func CreateSpouseRelationship( //nolint:dupl // this is not worth fixing
	ctx context.Context, spouseId1, spouseId2 int, relationship api.FamilyRelationship,
) neo4j.ManagedTransactionWork {
	convertedRelationship := StructToMap(relationship)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, CreateSpouseRelationshipCypherQuery, map[string]any{
			"id1":           spouseId1,
			"id2":           spouseId2,
			"Relationship1": convertedRelationship,
			"Relationship2": convertedRelationship,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		relationshipsRaw, ok := record.Get("relationships")
		if !ok {
			return nil, fmt.Errorf("no relationships found")
		}

		return relationshipsRaw, nil
	}
}
