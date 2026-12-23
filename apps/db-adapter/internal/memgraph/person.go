package memgraph

import (
	"context"
	"fmt"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func CreatePerson(ctx context.Context, person *api.PersonProperties) neo4j.ManagedTransactionWork {
	convertedPerson := StructToMap(person)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, CreatePersonCypherQuery, map[string]any{
			"Person": convertedPerson,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		return record.AsMap(), nil
	}
}

func GetPersonById(ctx context.Context, id int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, GetPersonCypherQuery, map[string]any{
			"id": id,
		})
		if err != nil {
			return nil, err
		}

		record, err := singleOrNotFound(ctx, result)
		if err != nil {
			return nil, err
		}

		person, ok := record.Get("person")
		if !ok {
			return nil, fmt.Errorf("person not found")
		}

		return person, nil
	}
}

// UpdatePerson returns ErrForbidden for an invite code on a profile that has a login already:
// whoever used the code would take the profile over.
func UpdatePerson(ctx context.Context, id int, person *api.PersonProperties) neo4j.ManagedTransactionWork { //nolint:lll // mirrors UpdateRecipe
	convertedPerson := StructToMap(person)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if person != nil && person.InviteCode != nil {
			stored, err := GetPersonById(ctx, id)(tx)
			if err != nil {
				return nil, err
			}

			node, _ := stored.(dbtype.Node)
			if login, _ := node.Props["google_id"].(string); login != "" {
				return nil, ErrForbidden
			}
		}

		result, err := tx.Run(ctx, UpdatePersonCypherQuery, map[string]any{
			"id":    id,
			"props": convertedPerson,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		person, ok := record.Get("person")
		if !ok {
			return nil, fmt.Errorf("person not found")
		}

		return person, nil
	}
}

func SoftDeletePerson(ctx context.Context, id int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, SoftDeletePersonCypherQuery, map[string]any{
			"id": id,
		})
		if err != nil {
			return nil, err
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		return record.AsMap(), nil
	}
}

// HardDeletePerson returns the ids ([]any) of the life events that were deleted because nobody else took part.
func HardDeletePerson(ctx context.Context, id int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, HardDeletePersonCypherQuery, map[string]any{
			"id": id,
		})
		if err != nil {
			return nil, err
		}

		if !result.Peek(ctx) {
			return []any{}, result.Err()
		}

		record, err := result.Single(ctx)
		if err != nil {
			return nil, err
		}

		return recordList(record, "deletedEvents"), nil
	}
}

// GetCloseFamilyMember returns ErrNotFound unless targetId is a blood relative or the spouse of userId.
func GetCloseFamilyMember(ctx context.Context, userId, targetId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, GetCloseFamilyMemberCypherQuery, map[string]any{
			"userId":   userId,
			"targetId": targetId,
		})
		if err != nil {
			return nil, err
		}

		record, err := singleOrNotFound(ctx, result)
		if err != nil {
			return nil, err
		}

		return record.AsMap(), nil
	}
}
