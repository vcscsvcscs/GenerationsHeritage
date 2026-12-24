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

func SoftDeletePerson(ctx context.Context, id, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := requireOwnLogin(ctx, tx, id, userId); err != nil {
			return nil, err
		}

		record, err := runSingle(ctx, tx, SoftDeletePersonCypherQuery, map[string]any{
			"id": id,
		})
		if err != nil {
			return nil, err
		}

		return record.AsMap(), nil
	}
}

// HardDeleted is what was removed along with a person, so that the media can be deleted too.
type HardDeleted struct {
	// Events are the ids of the life events nobody else took part in, Recipes those nobody else was connected to.
	Events, Recipes []any
}

// HardDeletePerson removes a soft deleted person and returns *HardDeleted.
func HardDeletePerson(ctx context.Context, id, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := requireOwnLogin(ctx, tx, id, userId); err != nil {
			return nil, err
		}

		return hardDelete(ctx, tx, id)
	}
}

func hardDelete(ctx context.Context, tx neo4j.ManagedTransaction, id int) (*HardDeleted, error) {
	result, err := tx.Run(ctx, HardDeletePersonCypherQuery, map[string]any{
		"id": id,
	})
	if err != nil {
		return nil, err
	}

	// Only soft deleted people match. Answering with success would get the media of a living profile wiped.
	if !result.Peek(ctx) {
		if failed := result.Err(); failed != nil {
			return nil, failed
		}

		return nil, ErrInvalidTransition
	}

	deleted := &HardDeleted{Events: []any{}, Recipes: []any{}}

	record, err := result.Single(ctx)
	if err != nil {
		return nil, err
	}

	deleted.Events = append(deleted.Events, recordList(record, "deletedEvents")...)
	deleted.Recipes = append(deleted.Recipes, recordList(record, "deletedRecipes")...)

	return deleted, nil
}

// GetCloseFamilyMember returns ErrNotFound unless targetId is a blood relative or the spouse of userId.
func GetCloseFamilyMember(ctx context.Context, userId, targetId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		record, err := runSingle(ctx, tx, GetCloseFamilyMemberCypherQuery, map[string]any{
			"userId":   userId,
			"targetId": targetId,
		})
		if err != nil {
			return nil, err
		}

		return record.AsMap(), nil
	}
}
