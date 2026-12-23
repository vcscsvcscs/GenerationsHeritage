package memgraph

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"reflect"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
	"go.uber.org/zap"
)

// Names shared by the parameters and results of several queries.
const (
	paramKey     = "key"
	paramMessage = "message"
	paramNow     = "now"
	paramStatus  = "status"
)

const (
	schemaAttempts   = 30
	schemaRetryPause = 2 * time.Second
)

const (
	propType       = "type"
	propImportance = "importance"
)

// VersionConflictError is returned when an edit is based on an outdated version of a life event.
type VersionConflictError struct {
	Current *api.LifeEvent
}

func (*VersionConflictError) Error() string {
	return "the life event was changed by someone else"
}

type participant struct {
	key, status string
	person
	invitedBy int64
}

// lifeEvent is a stored life event with the people linked to it. Deleted people are not among them.
type lifeEvent struct {
	updatedBy    *person
	props        map[string]any
	id           string
	participants []participant
	version      int
	comments     int
}

func (p *participant) is(status api.ParticipantStatus) bool {
	return p.status == string(status)
}

func (e *lifeEvent) participant(personId int64) *participant {
	for i := range e.participants {
		if e.participants[i].id == personId {
			return &e.participants[i]
		}
	}

	return nil
}

func (e *lifeEvent) accepted() int {
	count := 0
	for i := range e.participants {
		if e.participants[i].is(api.Accepted) {
			count++
		}
	}

	return count
}

func (e *lifeEvent) editableBy(viewer *Viewer) bool {
	return slices.ContainsFunc(e.participants, func(p participant) bool {
		return p.is(api.Accepted) && viewer.manages(p.id)
	})
}

// visibleTo reports whether the viewer can see someone who takes part, or was invited themselves.
func (e *lifeEvent) visibleTo(viewer *Viewer) bool {
	return slices.ContainsFunc(e.participants, func(p participant) bool {
		return (p.is(api.Accepted) && viewer.CanSee(p.id)) || viewer.answersFor(p.id)
	})
}

// toAPI returns the event as the viewer may see it.
func (e *lifeEvent) toAPI(viewer *Viewer) (*api.LifeEvent, error) {
	encoded, err := json.Marshal(e.props)
	if err != nil {
		return nil, err
	}

	shown := &api.LifeEvent{}
	if err = json.Unmarshal(encoded, shown); err != nil {
		return nil, fmt.Errorf("could not read life event %s: %w", e.id, err)
	}

	shown.CommentCount = e.comments
	shown.CanEdit = e.editableBy(viewer)
	shown.CanDelete = shown.CanEdit && e.accepted() == 1
	shown.Participants = []api.EventParticipant{}
	if e.updatedBy != nil {
		updatedBy := viewer.show(e.updatedBy)
		shown.UpdatedBy = &updatedBy
	}

	for i := range e.participants {
		p := &e.participants[i]
		if !e.showsParticipant(viewer, p) {
			continue
		}

		shown.Participants = append(shown.Participants, api.EventParticipant{
			Key:        p.key,
			Person:     viewer.show(&p.person),
			Status:     api.ParticipantStatus(p.status),
			IsMe:       p.id == viewer.id,
			CanRespond: !p.is(api.Accepted) && viewer.answersFor(p.id),
			CanRemove:  e.checkRemoval(viewer, p) == nil && viewer.CanSee(p.id),
		})
	}

	return shown, nil
}

// showsParticipant reports whether the viewer may know that someone, perhaps left anonymous, is on the event.
// Open and declined invites are only the business of the people involved.
func (e *lifeEvent) showsParticipant(viewer *Viewer, p *participant) bool {
	return p.is(api.Accepted) || e.editableBy(viewer) || viewer.answersFor(p.id)
}

// checkRemoval reports whether the viewer may withdraw the participant's invite or make them leave.
func (e *lifeEvent) checkRemoval(viewer *Viewer, p *participant) error {
	switch api.ParticipantStatus(p.status) {
	case api.Accepted:
		if !viewer.manages(p.id) {
			return ErrForbidden
		}
		if e.accepted() == 1 {
			return ErrInvalidTransition // the last one deletes the event instead
		}
	case api.Pending:
		if !e.editableBy(viewer) {
			return ErrForbidden
		}
	default:
		// Withdrawing a declined invite would allow inviting the same person over and over.
		return ErrInvalidTransition
	}

	return nil
}

func lifeEventFromRecord(record *neo4j.Record) *lifeEvent {
	rawProps, _ := record.Get("event")
	props, _ := rawProps.(map[string]any)
	rawComments, _ := record.Get("comments")
	comments, _ := rawComments.(int64)
	id, _ := props["id"].(string)
	version, _ := props["version"].(int64)

	event := &lifeEvent{id: id, version: int(version), comments: int(comments), props: props}
	for _, raw := range recordList(record, "participants") {
		entry, ok := raw.(map[string]any)
		if !ok {
			continue
		}

		key, _ := entry[paramKey].(string)
		status, _ := entry[paramStatus].(string)
		invitedBy, _ := entry["invited_by"].(int64)
		event.participants = append(event.participants, participant{
			person: personFromMap(entry), key: key, status: status, invitedBy: invitedBy,
		})
	}

	if raw, _ := record.Get("updated_by"); raw != nil {
		entry, _ := raw.(map[string]any)
		updatedBy := personFromMap(entry)
		event.updatedBy = &updatedBy
	}

	return event
}

func getLifeEvents(ctx context.Context, tx neo4j.ManagedTransaction, ids []any) ([]*lifeEvent, error) {
	result, err := tx.Run(ctx, GetLifeEventsCypherQuery, map[string]any{"ids": ids})
	if err != nil {
		return nil, err
	}

	records, err := result.Collect(ctx)
	if err != nil {
		return nil, err
	}

	events := make([]*lifeEvent, 0, len(records))
	for _, record := range records {
		events = append(events, lifeEventFromRecord(record))
	}

	return events, nil
}

// getLifeEvent returns ErrNotFound for events the viewer may not see, so their existence is not revealed.
func getLifeEvent(
	ctx context.Context, tx neo4j.ManagedTransaction, viewer *Viewer, id string,
) (*lifeEvent, error) {
	events, err := getLifeEvents(ctx, tx, []any{id})
	if err != nil {
		return nil, err
	}

	if len(events) != 1 || !events[0].visibleTo(viewer) {
		return nil, ErrNotFound
	}

	return events[0], nil
}

func showLifeEvent(
	ctx context.Context, tx neo4j.ManagedTransaction, viewer *Viewer, id string,
) (*api.LifeEvent, error) {
	event, err := getLifeEvent(ctx, tx, viewer, id)
	if err != nil {
		return nil, err
	}

	return event.toAPI(viewer)
}

// GetLifeEvent returns an *api.LifeEvent.
func GetLifeEvent(ctx context.Context, id string, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		return showLifeEvent(ctx, tx, viewer, id)
	}
}

// SearchLifeEvents returns the api.LifeEvents that any of the people accepted, each event once.
// People the user cannot see are skipped.
func SearchLifeEvents(ctx context.Context, personIds []int, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		visible := []any{}
		for _, id := range personIds {
			if viewer.CanSee(int64(id)) {
				visible = append(visible, int64(id))
			}
		}

		events, err := lifeEventsOfPeople(ctx, tx, visible, api.Accepted)
		if err != nil {
			return nil, err
		}

		found := &api.LifeEvents{Events: make([]api.LifeEvent, 0, len(events))}
		for _, event := range events {
			shown, err := event.toAPI(viewer)
			if err != nil {
				return nil, err
			}
			found.Events = append(found.Events, *shown)
		}

		return found, nil
	}
}

func lifeEventsOfPeople(
	ctx context.Context, tx neo4j.ManagedTransaction, personIds []any, status api.ParticipantStatus,
) ([]*lifeEvent, error) {
	record, err := runSingle(ctx, tx, GetLifeEventIdsOfPeopleCypherQuery, map[string]any{
		"personIds": personIds,
		paramStatus: string(status),
	})
	if err != nil {
		return nil, err
	}

	return getLifeEvents(ctx, tx, recordList(record, "ids"))
}

// GetLifeEventInvites returns the pending api.LifeEventInvites the user may answer:
// their own, and those of profiles they manage that have no login.
func GetLifeEventInvites(ctx context.Context, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		answersFor := []any{viewer.id}
		for id := range viewer.managed {
			if viewer.answersFor(id) {
				answersFor = append(answersFor, id)
			}
		}

		events, err := lifeEventsOfPeople(ctx, tx, answersFor, api.Pending)
		if err != nil {
			return nil, err
		}

		inviters, err := getInviters(ctx, tx, events)
		if err != nil {
			return nil, err
		}

		found := &api.LifeEventInvites{Invites: []api.LifeEventInvite{}}
		for _, event := range events {
			shown, err := event.toAPI(viewer)
			if err != nil {
				return nil, err
			}

			for i := range event.participants {
				p := &event.participants[i]
				if !p.is(api.Pending) || !viewer.answersFor(p.id) {
					continue
				}

				// Visibility is not mutual, so whoever invited someone is always named to them.
				invitedBy := api.EventPerson{Hidden: true}
				if inviter, ok := inviters[p.invitedBy]; ok {
					invitedBy = inviter.toAPI()
				}
				found.Invites = append(found.Invites, api.LifeEventInvite{
					Event: *shown, Person: viewer.show(&p.person), IsMe: p.id == viewer.id, InvitedBy: invitedBy,
				})
			}
		}

		return found, nil
	}
}

func getInviters(
	ctx context.Context, tx neo4j.ManagedTransaction, events []*lifeEvent,
) (map[int64]*person, error) {
	ids := []any{}
	for _, event := range events {
		for i := range event.participants {
			ids = append(ids, event.participants[i].invitedBy)
		}
	}

	return getPeople(ctx, tx, ids)
}

func getPeople(ctx context.Context, tx neo4j.ManagedTransaction, ids []any) (map[int64]*person, error) {
	record, err := runSingle(ctx, tx, GetPeopleByIdsCypherQuery, map[string]any{"ids": ids})
	if err != nil {
		return nil, err
	}

	people := map[int64]*person{}
	for _, raw := range recordList(record, "people") {
		props, _ := raw.(map[string]any)
		p := personFromMap(props)
		people[p.id] = &p
	}

	return people, nil
}

// lifeEventProps returns the properties to store, with the defaults filled in.
func lifeEventProps(input *api.LifeEventInput) map[string]any {
	props := StructToMap(input)
	setLifeEventDefaults(props)
	setStopDefaults(props)

	return props
}

func setStopDefaults(props map[string]any) {
	stops, _ := props["stops"].([]any)
	for _, stop := range stops {
		if stop, ok := stop.(map[string]any); ok {
			setLifeEventDefaults(stop)
		}
	}
}

func setLifeEventDefaults(props map[string]any) {
	if _, ok := props[propType]; !ok {
		props[propType] = string(api.Personal)
	}
	if _, ok := props[propImportance]; !ok {
		props[propImportance] = string(api.Medium)
	}
}

// CreateLifeEvent creates an event on a profile the user manages and invites others to it.
// It returns the created *api.LifeEvent.
func CreateLifeEvent(
	ctx context.Context, personId, userId int, input *api.LifeEventInput, inviteIds []int,
) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		if !viewer.manages(int64(personId)) {
			return nil, ErrForbidden
		}

		id := uuid.NewString()
		if _, err = runSingle(ctx, tx, CreateLifeEventCypherQuery, map[string]any{
			"personId": personId,
			"userId":   userId,
			"id":       id,
			paramKey:   uuid.NewString(),
			"props":    lifeEventProps(input),
			paramNow:   time.Now().Unix(),
		}); err != nil {
			return nil, err
		}

		if err := invite(ctx, tx, viewer, id, inviteIds); err != nil {
			return nil, err
		}

		return showLifeEvent(ctx, tx, viewer, id)
	}
}

// invite links people to an event. People who are already invited or take part are left as they are.
func invite(ctx context.Context, tx neo4j.ManagedTransaction, viewer *Viewer, eventId string, personIds []int) error {
	event, err := getLifeEvent(ctx, tx, viewer, eventId)
	if err != nil {
		return err
	}

	invited := map[int]bool{}
	for _, personId := range personIds {
		if !viewer.CanSee(int64(personId)) {
			return ErrForbidden
		}

		existing := event.participant(int64(personId))
		if existing != nil && existing.is(api.Declined) {
			return ErrInvalidTransition
		}

		if existing != nil || invited[personId] {
			continue
		}
		invited[personId] = true

		status := api.Pending
		if viewer.answersFor(int64(personId)) {
			status = api.Accepted
		}

		if _, err = runSingle(ctx, tx, InviteToLifeEventCypherQuery, map[string]any{
			"id":        eventId,
			"personId":  personId,
			"userId":    viewer.id,
			paramKey:    uuid.NewString(),
			paramStatus: string(status),
			paramNow:    time.Now().Unix(),
		}); err != nil {
			return err
		}
	}

	return nil
}

// ParseLifeEventChanges returns the properties to change. Those that are null in the body are nil, which removes them.
func ParseLifeEventChanges(body []byte) (map[string]any, error) {
	var input api.LifeEventInput
	if err := json.Unmarshal(body, &input); err != nil {
		return nil, err
	}

	var sent map[string]any
	if err := json.Unmarshal(body, &sent); err != nil {
		return nil, err
	}

	if len(sent) == 0 {
		return nil, errors.New("there is nothing to change")
	}

	changes := StructToMap(&input)
	setStopDefaults(changes)
	allowed := jsonNames(reflect.TypeFor[api.LifeEventInput]())
	for name, value := range sent {
		if !slices.Contains(allowed, name) { // decoding ignores case, but the names end up on the stored event
			return nil, fmt.Errorf("unknown field %q", name)
		}
		if value != nil {
			continue
		}
		if name == propType || name == propImportance {
			return nil, fmt.Errorf("%s cannot be removed", name)
		}
		changes[name] = nil
	}

	return changes, nil
}

// with returns the contents the event would have after the changes.
func (e *lifeEvent) with(changes map[string]any) (*api.LifeEventInput, error) {
	props := maps.Clone(e.props)
	maps.Copy(props, changes)
	encoded, err := json.Marshal(props)
	if err != nil {
		return nil, err
	}

	changed := &api.LifeEventInput{}
	err = json.Unmarshal(encoded, changed)

	return changed, err
}

// UpdateLifeEvent changes the given properties of an event and returns the new *api.LifeEvent.
// It returns a *VersionConflictError if the event is no longer at version, and an *InvalidError
// if validate rejects the event as it would be after the changes.
func UpdateLifeEvent(
	ctx context.Context, id string, userId, version int,
	changes map[string]any, validate func(*api.LifeEventInput) error,
) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, event, err := getEditable(ctx, tx, id, userId)
		if err != nil {
			return nil, err
		}

		if versionErr := checkVersion(event, viewer, version); versionErr != nil {
			return nil, versionErr
		}

		changed, err := event.with(changes)
		if err != nil {
			return nil, err
		}

		if invalid := validate(changed); invalid != nil {
			return nil, &InvalidError{Err: invalid}
		}

		if _, err = runSingle(ctx, tx, UpdateLifeEventCypherQuery, map[string]any{
			"id":      id,
			"userId":  userId,
			"version": version,
			"changes": changes,
			paramNow:  time.Now().Unix(),
		}); err != nil {
			return nil, err
		}

		return showLifeEvent(ctx, tx, viewer, id)
	}
}

// getEditable returns ErrNotFound if the user cannot see the event and ErrForbidden if they cannot edit it.
func getEditable(
	ctx context.Context, tx neo4j.ManagedTransaction, id string, userId int,
) (*Viewer, *lifeEvent, error) {
	viewer, err := getViewer(ctx, tx, userId)
	if err != nil {
		return nil, nil, err
	}

	event, err := getLifeEvent(ctx, tx, viewer, id)
	if err != nil {
		return nil, nil, err
	}

	if !event.editableBy(viewer) {
		return nil, nil, ErrForbidden
	}

	return viewer, event, nil
}

func checkVersion(event *lifeEvent, viewer *Viewer, version int) error {
	if event.version == version {
		return nil
	}

	current, err := event.toAPI(viewer)
	if err != nil {
		return err
	}

	return &VersionConflictError{Current: current}
}

// lock makes concurrent changes to the event's participants fail and be retried by the driver,
// so that checks made after it stay true until the transaction ends.
func lock(ctx context.Context, tx neo4j.ManagedTransaction, id string) error {
	_, err := runSingle(ctx, tx, LockLifeEventCypherQuery, map[string]any{"id": id})

	return err
}

// DeleteLifeEvent deletes an event with its comments and open invites. Only its last participant can.
func DeleteLifeEvent(ctx context.Context, id string, userId, version int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := lock(ctx, tx, id); err != nil {
			return nil, err
		}

		viewer, event, err := getEditable(ctx, tx, id, userId)
		if err != nil {
			return nil, err
		}

		if versionErr := checkVersion(event, viewer, version); versionErr != nil {
			return nil, versionErr
		}

		if event.accepted() != 1 {
			return nil, ErrInvalidTransition
		}

		_, err = tx.Run(ctx, DeleteLifeEventCypherQuery, map[string]any{"id": id})

		return nil, err
	}
}

// InviteToLifeEvent tags people on an event the user takes part in and returns the *api.LifeEvent.
func InviteToLifeEvent(ctx context.Context, id string, userId int, personIds []int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := lock(ctx, tx, id); err != nil {
			return nil, err
		}

		viewer, _, err := getEditable(ctx, tx, id, userId)
		if err != nil {
			return nil, err
		}

		if err := invite(ctx, tx, viewer, id, personIds); err != nil {
			return nil, err
		}

		return showLifeEvent(ctx, tx, viewer, id)
	}
}

// AnswerLifeEventInvite accepts or declines an invite and returns the *api.LifeEvent.
// A declined invite can still be accepted later. Repeating an answer changes nothing.
func AnswerLifeEventInvite(
	ctx context.Context, id string, userId, personId int, accept bool,
) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := lock(ctx, tx, id); err != nil {
			return nil, err
		}

		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		event, err := getLifeEvent(ctx, tx, viewer, id)
		if err != nil {
			return nil, err
		}

		invited := event.participant(int64(personId))
		if !viewer.answersFor(int64(personId)) {
			return nil, ErrForbidden
		}
		if invited == nil {
			return nil, ErrNotFound
		}

		answer := api.Declined
		if accept {
			answer = api.Accepted
		}

		if invited.is(api.Accepted) && !accept {
			return nil, ErrInvalidTransition // they have to leave instead
		}

		if !invited.is(answer) {
			if _, err = runSingle(ctx, tx, SetLifeEventStatusCypherQuery, map[string]any{
				"id":        id,
				"personId":  personId,
				paramStatus: string(answer),
				paramNow:    time.Now().Unix(),
			}); err != nil {
				return nil, err
			}
		}

		return showLifeEvent(ctx, tx, viewer, id)
	}
}

// RemoveLifeEventParticipant withdraws an open invite, or makes someone leave the event.
func RemoveLifeEventParticipant(ctx context.Context, id string, userId, personId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		if err := lock(ctx, tx, id); err != nil {
			return nil, err
		}

		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		event, err := getLifeEvent(ctx, tx, viewer, id)
		if err != nil {
			return nil, err
		}

		leaving := event.participant(int64(personId))
		if leaving == nil || !event.showsParticipant(viewer, leaving) || !viewer.CanSee(leaving.id) {
			return nil, ErrNotFound // the same answer for all, so that nobody can find out who was invited
		}

		if removalErr := event.checkRemoval(viewer, leaving); removalErr != nil {
			return nil, removalErr
		}

		_, err = runSingle(ctx, tx, RemoveLifeEventParticipantCypherQuery, map[string]any{
			"id":       id,
			"personId": personId,
		})

		return nil, err
	}
}

// EnsureLifeEventSchema creates the unique constraint and the index on LifeEvent ids. It is safe to repeat.
// Memgraph refuses while any other transaction is open, so it is tried again for a while.
func EnsureLifeEventSchema(ctx context.Context, logger *zap.Logger, driver neo4j.DriverWithContext) error {
	var err error
	for attempt := 1; attempt <= schemaAttempts; attempt++ {
		if err = createLifeEventSchema(ctx, driver); err == nil {
			return nil
		}

		logger.Warn("Could not create the life event schema", zap.Error(err), zap.Int("attempt", attempt))
		time.Sleep(schemaRetryPause)
	}

	return err
}

func createLifeEventSchema(ctx context.Context, driver neo4j.DriverWithContext) error {
	session := driver.NewSession(ctx, neo4j.SessionConfig{})
	defer session.Close(ctx)

	// Schema statements cannot run inside a managed transaction.
	for _, query := range []string{CreateLifeEventConstraintCypherQuery, CreateLifeEventIndexCypherQuery} {
		result, err := session.Run(ctx, query, nil)
		if err != nil {
			return err
		}
		if _, err = result.Consume(ctx); err != nil {
			return err
		}
	}

	return nil
}
