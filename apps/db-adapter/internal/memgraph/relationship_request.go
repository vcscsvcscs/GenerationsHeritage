package memgraph

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// RequestSent is returned instead of relationships while the other side still has to agree.
type RequestSent struct{}

// NewRelationship says that person Id2 is the Type of person Id1.
type NewRelationship struct {
	Props api.FamilyRelationship
	Type  api.RelationshipType
	// agreed are those known to want this, which also counts for the sibling links that follow from it.
	agreed   []int
	Id1, Id2 int
}

// relationshipRequest is stored as an edge of its own type, so that no query for the family can follow it.
type relationshipRequest struct {
	declinedBy *int64
	id         string
	awaiting   []int64
	person1    person
	person2    person
	NewRelationship
	requestedBy int64
	requestedAt int64
}

// create stores the relationship, which everyone involved agreed to.
func (r *NewRelationship) create(ctx context.Context, tx neo4j.ManagedTransaction) (any, error) {
	props := r.Props
	props.Verified = api.BoolPtr(true)

	switch r.Type {
	case api.RelationshipTypeChild:
		return CreateChildParentRelationship(ctx, r.Id2, r.Id1, props, r.agreed...)(tx)
	case api.RelationshipTypeParent:
		return CreateChildParentRelationship(ctx, r.Id1, r.Id2, props, r.agreed...)(tx)
	case api.RelationshipTypeSibling:
		return CreateSiblingRelationship(ctx, r.Id1, r.Id2, props)(tx)
	case api.RelationshipTypeSpouse:
		return CreateSpouseRelationship(ctx, r.Id1, r.Id2, props)(tx)
	default:
		return nil, &InvalidError{Err: errors.New("invalid relationship type")}
	}
}

// AddRelationship creates the relationship if the user may agree to it for both people. Otherwise it only stores a
// request, returns RequestSent, and those the user cannot answer for have to agree first.
func AddRelationship(ctx context.Context, userId int, added *NewRelationship) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		if !viewer.manages(int64(added.Id1)) && !viewer.manages(int64(added.Id2)) {
			return nil, ErrProfileNotVisible
		}

		related, err := lockPeople(ctx, tx, added.Id1, added.Id2)
		if err != nil {
			return nil, err
		}

		awaiting := []any{}
		for _, id := range []int{added.Id1, added.Id2} {
			if !viewer.answersFor(int64(id)) {
				awaiting = append(awaiting, int64(id))
			}
		}

		if replaceErr := replaceRequests(ctx, tx, viewer, added); replaceErr != nil {
			return nil, replaceErr
		}

		if len(awaiting) == 0 {
			added.agreed = []int{userId}
			created, createErr := added.create(ctx, tx)
			if createErr != nil {
				return nil, createErr
			}

			// Relationships that existed already are returned as they are stored.
			relationships, _ := created.([]any)

			return created, viewer.hideDetails(ctx, tx, relationships)
		}

		if related {
			return nil, ErrInvalidTransition
		}

		if err := storeRequest(ctx, tx, added, awaiting, viewer.id); err != nil {
			return nil, err
		}

		return RequestSent{}, nil
	}
}

// storeRequest keeps the relationship until those awaiting agree to it.
func storeRequest(
	ctx context.Context, tx neo4j.ManagedTransaction, added *NewRelationship, awaiting []any, requestedBy int64,
) error {
	props := added.Props
	props.Verified = nil
	_, err := runSingle(ctx, tx, CreateRelationshipRequestCypherQuery, map[string]any{
		"id1": added.Id1,
		"id2": added.Id2,
		"request": map[string]any{
			"id":           uuid.NewString(),
			propType:       string(added.Type),
			"relationship": StructToMap(props),
			"awaiting":     awaiting,
			"requested_by": requestedBy,
			"requested_at": time.Now().Unix(),
		},
	})

	return err
}

// lockPeople makes concurrent changes between the two people fail and be retried.
// It returns whether they are family already.
func lockPeople(ctx context.Context, tx neo4j.ManagedTransaction, id1, id2 int) (bool, error) {
	record, err := runSingle(ctx, tx, LockPeopleCypherQuery, map[string]any{"id1": id1, "id2": id2})
	if err != nil {
		return false, err
	}

	raw, _ := record.Get("related")
	related, _ := raw.(bool)

	return related, nil
}

// replaceRequests removes earlier requests between the two people. Someone who declined is not asked again:
// it returns ErrInvalidTransition unless the user answers for them.
func replaceRequests(ctx context.Context, tx neo4j.ManagedTransaction, viewer *Viewer, added *NewRelationship) error {
	requests, err := requestsOf(ctx, tx, []any{int64(added.Id1)})
	if err != nil {
		return err
	}

	for i := range requests {
		request := &requests[i]
		between := request.Id1 == added.Id2 || request.Id2 == added.Id2
		if between && request.declinedBy != nil && !viewer.answersFor(*request.declinedBy) {
			return ErrInvalidTransition
		}
	}

	return deleteRequests(ctx, tx, added)
}

func deleteRequests(ctx context.Context, tx neo4j.ManagedTransaction, between *NewRelationship) error {
	_, err := tx.Run(ctx, DeleteRelationshipRequestsCypherQuery, map[string]any{"id1": between.Id1, "id2": between.Id2})

	return err
}

func requestsOf(ctx context.Context, tx neo4j.ManagedTransaction, personIds []any) ([]relationshipRequest, error) {
	record, err := runSingle(ctx, tx, GetRelationshipRequestsCypherQuery, map[string]any{"personIds": personIds})
	if err != nil {
		return nil, err
	}

	requests := []relationshipRequest{}
	for _, raw := range recordList(record, "requests") {
		entry, _ := raw.(map[string]any)
		props, _ := entry["request"].(map[string]any)
		person1, _ := entry["person1"].(map[string]any)
		person2, _ := entry["person2"].(map[string]any)

		request := relationshipRequest{person1: personFromMap(person1), person2: personFromMap(person2)}
		request.Id1, request.Id2 = int(request.person1.id), int(request.person2.id)
		request.id, _ = props["id"].(string)
		request.requestedBy, _ = props["requested_by"].(int64)
		request.requestedAt, _ = props["requested_at"].(int64)
		relationType, _ := props[propType].(string)
		request.Type = api.RelationshipType(relationType)
		if declinedBy, ok := props["declined_by"].(int64); ok {
			request.declinedBy = &declinedBy
		}

		awaiting, _ := props["awaiting"].([]any)
		for _, id := range awaiting {
			if id, ok := id.(int64); ok {
				request.awaiting = append(request.awaiting, id)
			}
		}

		if err := fromMap(props["relationship"], &request.Props); err != nil {
			return nil, err
		}
		requests = append(requests, request)
	}

	return requests, nil
}

func (r *relationshipRequest) canAnswer(viewer *Viewer) bool {
	return slices.ContainsFunc(r.awaiting, viewer.answersFor)
}

// openRequests returns the requests the viewer may answer or withdraw.
func openRequests(ctx context.Context, tx neo4j.ManagedTransaction, viewer *Viewer) ([]relationshipRequest, error) {
	people := []any{viewer.id}
	for id := range viewer.managed {
		people = append(people, id)
	}

	requests, err := requestsOf(ctx, tx, people)
	if err != nil {
		return nil, err
	}

	return slices.DeleteFunc(requests, func(r relationshipRequest) bool {
		return r.declinedBy != nil || (!r.canAnswer(viewer) && r.requestedBy != viewer.id)
	}), nil
}

// GetRelationshipRequests returns the *api.RelationshipRequests the user may answer or withdraw.
func GetRelationshipRequests(ctx context.Context, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		requests, err := openRequests(ctx, tx, viewer)
		if err != nil {
			return nil, err
		}

		requesterIds := []any{}
		for i := range requests {
			requesterIds = append(requesterIds, requests[i].requestedBy)
		}

		requesters, err := getPeople(ctx, tx, requesterIds)
		if err != nil {
			return nil, err
		}

		found := &api.RelationshipRequests{Requests: []api.RelationshipRequest{}}
		for i := range requests {
			found.Requests = append(found.Requests, requests[i].toAPI(viewer, requesters))
		}

		return found, nil
	}
}

func (r *relationshipRequest) toAPI(viewer *Viewer, requesters map[int64]*person) api.RelationshipRequest {
	requestedAt := int(r.requestedAt)
	shown := api.RelationshipRequest{
		Id:           r.id,
		Type:         r.Type,
		Relationship: &r.Props,
		Person1:      viewer.show(&r.person1),
		Person2:      viewer.show(&r.person2),
		RequestedBy:  api.EventPerson{Hidden: true},
		RequestedAt:  &requestedAt,
		CanAnswer:    r.canAnswer(viewer),
		CanWithdraw:  r.requestedBy == viewer.id,
	}

	// Whoever has to answer needs to know who is asking and about whom.
	if shown.CanAnswer {
		shown.Person1, shown.Person2 = r.person1.toAPI(), r.person2.toAPI()
	}
	if requester, ok := requesters[r.requestedBy]; ok {
		shown.RequestedBy = requester.toAPI()
	}

	return shown
}

// lockRequest returns ErrNotFound if the user has nothing to do with the request.
func lockRequest(
	ctx context.Context, tx neo4j.ManagedTransaction, id string, userId int,
) (*Viewer, *relationshipRequest, error) {
	viewer, err := getViewer(ctx, tx, userId)
	if err != nil {
		return nil, nil, err
	}

	requests, err := openRequests(ctx, tx, viewer)
	if err != nil {
		return nil, nil, err
	}

	index := slices.IndexFunc(requests, func(r relationshipRequest) bool { return r.id == id })
	if index < 0 {
		return nil, nil, ErrNotFound
	}
	request := &requests[index]
	_, err = lockPeople(ctx, tx, request.Id1, request.Id2)

	return viewer, request, err
}

func (r *relationshipRequest) update(ctx context.Context, tx neo4j.ManagedTransaction, changes map[string]any) error {
	_, err := runSingle(ctx, tx, UpdateRelationshipRequestCypherQuery, map[string]any{
		"id": r.id, "id2": r.Id2, paramChanges: changes,
	})

	return err
}

// AcceptRelationshipRequest agrees for everyone the user answers for,
// and creates the relationship once nobody is left to ask.
func AcceptRelationshipRequest(ctx context.Context, id string, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, request, err := lockRequest(ctx, tx, id, userId)
		if err != nil {
			return nil, err
		}

		if !request.canAnswer(viewer) {
			return nil, ErrNotFound
		}

		remaining := []any{}
		for _, personId := range request.awaiting {
			if !viewer.answersFor(personId) {
				remaining = append(remaining, personId)
			}
		}

		if len(remaining) > 0 {
			return nil, request.update(ctx, tx, map[string]any{"awaiting": remaining})
		}

		if deleteErr := deleteRequests(ctx, tx, &request.NewRelationship); deleteErr != nil {
			return nil, deleteErr
		}

		// Nobody is left to ask, so both ends of the link agreed, also those who did so earlier.
		request.agreed = []int{userId, int(request.requestedBy), request.Id1, request.Id2}
		_, err = request.create(ctx, tx)

		return nil, err
	}
}

// DeleteRelationshipRequest withdraws the user's own request, or declines one. A declined request is kept,
// so that the same people cannot be asked over and over.
func DeleteRelationshipRequest(ctx context.Context, id string, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, request, err := lockRequest(ctx, tx, id, userId)
		if err != nil {
			return nil, err
		}

		if request.requestedBy == viewer.id {
			return nil, deleteRequests(ctx, tx, &request.NewRelationship)
		}

		declinedBy := request.awaiting[slices.IndexFunc(request.awaiting, viewer.answersFor)]

		return nil, request.update(ctx, tx, map[string]any{"declined_by": declinedBy})
	}
}
