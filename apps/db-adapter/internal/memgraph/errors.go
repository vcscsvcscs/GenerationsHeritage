package memgraph

import (
	"context"
	"errors"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
)

var (
	// ErrNotFound is returned when a query expected to match a record matched none.
	ErrNotFound = errors.New("resource not found")
	// ErrRecipeNotDeleted is returned when hard deleting a recipe that was not soft deleted first.
	ErrRecipeNotDeleted = errors.New("recipe must be soft deleted before it can be hard deleted")
	// ErrProfileNotVisible is returned when the user may not see the profile a request is about.
	ErrProfileNotVisible = errors.New("user does not have access to this person")
	// ErrForbidden is returned when the user can see a life event but may not do this with it.
	ErrForbidden = errors.New("user is not allowed to do this")
	// ErrInvalidTransition is returned when a participant's status does not allow the requested change.
	ErrInvalidTransition = errors.New("this is not possible in the current state of the life event")
)

// InvalidError is returned when a change would leave something in a state that is not allowed.
type InvalidError struct {
	Err error
}

func (e *InvalidError) Error() string { return e.Err.Error() }

func (e *InvalidError) Unwrap() error { return e.Err }

// singleOrNotFound returns the only record of the result, or ErrNotFound if the result is empty.
func singleOrNotFound(ctx context.Context, result neo4j.ResultWithContext) (*neo4j.Record, error) {
	if !result.Peek(ctx) {
		if err := result.Err(); err != nil {
			return nil, err
		}

		return nil, ErrNotFound
	}

	return result.Single(ctx)
}
