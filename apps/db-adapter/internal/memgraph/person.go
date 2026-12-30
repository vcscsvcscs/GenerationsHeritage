package memgraph

import (
	"context"
	"fmt"
	"reflect"
	"slices"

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

// CreatePersonAndRelationship adds a relative without a login to a person the user manages, and returns the person
// with the relationships. Once someone has a login only they can do that.
func CreatePersonAndRelationship(
	ctx context.Context, id, userId int, added *api.CreatePersonAndRelationshipJSONBody,
) neo4j.ManagedTransactionWork {
	person := StructToMap(added.Person)
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := managingViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		if !viewer.manages(int64(id)) {
			return nil, ErrProfileNotVisible
		}

		// Also makes this conflict with someone claiming the profile.
		if denied := requireOwnLogin(ctx, tx, id, userId); denied != nil {
			return nil, denied
		}

		record, err := runSingle(ctx, tx, CreatePersonCypherQuery, map[string]any{"Person": person})
		if err != nil {
			return nil, err
		}
		created, _ := record.Get("person")
		node, ok := created.(dbtype.Node)
		if !ok {
			return nil, fmt.Errorf("person not found")
		}
		newId := int(node.Id) //nolint:staticcheck // this is a difference in neo4j and memgraph

		if _, err = runSingle(ctx, tx, CreateAdminRelationshipCypherQuery, map[string]any{
			"id1": userId, "id2": newId,
		}); err != nil {
			return nil, err
		}

		relationships, err := relate(ctx, userId, id, newId, *added.Type, added.Relationship)(tx)
		if err != nil {
			return nil, err
		}

		return map[string]any{"person": created, "relationships": relationships}, nil
	}
}

// relate links newId to id as the given kind of relative.
func relate(
	ctx context.Context, userId, id, newId int, kind api.CreatePersonAndRelationshipJSONBodyType,
	relationship api.FamilyRelationship,
) neo4j.ManagedTransactionWork {
	switch kind {
	case api.CreatePersonAndRelationshipJSONBodyTypeChild:
		return CreateChildParentRelationship(ctx, newId, id, relationship, userId)
	case api.CreatePersonAndRelationshipJSONBodyTypeParent:
		return CreateChildParentRelationship(ctx, id, newId, relationship, userId)
	case api.CreatePersonAndRelationshipJSONBodyTypeSibling:
		return CreateSiblingRelationship(ctx, id, newId, relationship)
	default:
		return CreateSpouseRelationship(ctx, newId, id, relationship)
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

// personKeptProperties returns the properties a person cannot be without, and those that decide about access.
func personKeptProperties() []string {
	return []string{
		"first_name", "last_name", "born", "mothers_first_name", "mothers_last_name", // required by the constraints
		"google_id", "invite_code", "limit",
	}
}

// PersonNullProperties returns the properties to remove from a person: those the JSON object body explicitly
// sets to null. Properties that have to stay are left out, so a null does not change them.
func PersonNullProperties(body []byte) ([]string, error) {
	kept := personKeptProperties()
	removable := slices.DeleteFunc(jsonNames(reflect.TypeFor[api.PersonProperties]()), func(name string) bool {
		return slices.Contains(kept, name)
	})

	return nullProperties(body, removable)
}

// UpdatePerson sets the non nil properties of person and removes the properties named in remove.
// It returns ErrForbidden for an invite code on a profile that has a login already:
// whoever used the code would take the profile over.
func UpdatePerson(
	ctx context.Context, id int, person *api.PersonProperties, remove []string,
) neo4j.ManagedTransactionWork {
	convertedPerson := StructToMap(person)
	for _, name := range remove {
		convertedPerson[name] = nil // setting a property to null removes it
	}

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

	if len(deleted.Events) == 0 {
		return deleted, nil
	}

	return deleted, unlinkHealthRecords(ctx, tx, deleted.Events)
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
