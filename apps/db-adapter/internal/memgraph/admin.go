package memgraph

import (
	"context"
	"errors"
	"fmt"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
)

func CreateAdminRelationship(ctx context.Context, personId, adminId, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		if denied := requireOwnLogin(ctx, tx, personId, userId); denied != nil {
			return nil, denied
		}

		// Checked first, so that nothing is revealed about people the user cannot see.
		if !viewer.CanSee(int64(adminId)) {
			return nil, ErrForbidden
		}

		login, err := lockLogin(ctx, tx, adminId)
		if err != nil {
			return nil, err
		}

		if !login {
			return nil, &InvalidError{Err: errors.New("only someone with a login can be an admin")}
		}

		record, err := runSingle(ctx, tx, CreateAdminRelationshipCypherQuery, map[string]any{
			"id1": adminId,
			"id2": personId,
		})
		if err != nil {
			return nil, err
		}

		return record.AsMap(), nil
	}
}

// lockLogin reports whether the person has a login of their own.
func lockLogin(ctx context.Context, tx neo4j.ManagedTransaction, personId int) (bool, error) {
	record, err := runSingle(ctx, tx, LockPersonLoginCypherQuery, map[string]any{"id": personId})
	if err != nil {
		return false, err
	}

	raw, _ := record.Get("has_login")
	login, _ := raw.(bool)

	return login, nil
}

// requireOwnLogin returns ErrForbidden if the person has a login and is not the user:
// only they themselves decide who manages their profile and whether it is deleted.
func requireOwnLogin(ctx context.Context, tx neo4j.ManagedTransaction, personId, userId int) error {
	login, err := lockLogin(ctx, tx, personId)
	if err != nil {
		return err
	}

	if login && personId != userId {
		return ErrForbidden
	}

	return nil
}

// DeleteAdminRelationship takes the admin role of adminId away. Once a person has a login,
// only they can do that to others. Giving up the own role is always possible.
func DeleteAdminRelationship(ctx context.Context, personId, adminId, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if adminId != userId {
			if err := requireOwnLogin(ctx, tx, personId, userId); err != nil {
				return nil, err
			}
		}

		result, err := tx.Run(ctx, DeleteAdminRelationshipCypherQuery, map[string]any{
			"id1": adminId,
			"id2": personId,
		})
		if err != nil {
			return nil, err
		}

		if result.Peek(ctx) {
			return nil, fmt.Errorf("there was a returned value, when deleting admin but there should be none")
		}

		return nil, nil
	}
}

// GetAdminRelationship returns the Admin relationship from adminId to userId, or ErrNotFound if there is none.
func GetAdminRelationship(ctx context.Context, userId, adminId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, GetAdminRelationshipCypherQuery, map[string]any{
			"id1": adminId,
			"id2": userId,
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

func GetProfileAdmins(ctx context.Context, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, GetProfileAdminsCypherQuery, map[string]any{
			"id": userId,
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

func GetManagedProfiles(ctx context.Context, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		result, err := tx.Run(ctx, GetManagedProfilesCypherQuery, map[string]any{
			"id": userId,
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
