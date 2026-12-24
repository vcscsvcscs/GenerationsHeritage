package memgraph

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const (
	maxHealthRecords = 200

	propVisibility   = "visibility"
	propEventID      = "event_id"
	propTermID       = "term_id"
	propCauseOfDeath = "cause_of_death"
	paramPersonID    = "personId"
	paramUserID      = "userId"
	paramChanges     = "changes"
	propVersion      = "version"
	propCategory     = "category"
)

// ErrConsentRequired is returned when someone writes health data without having consented to it being stored.
var ErrConsentRequired = errors.New("consent to storing health data is required")

// RecordConflictError is returned when an edit is based on an outdated version of a health record.
type RecordConflictError struct {
	Current *api.HealthRecord
}

func (*RecordConflictError) Error() string {
	return "the health record was changed by someone else"
}

// healthAccess is what a user may do with the health records of one person.
type healthAccess struct {
	viewer *Viewer
	// visibilities are those of the records the user may see.
	visibilities []api.HealthVisibility
	personId     int
	manages      bool
}

func (a *healthAccess) sees(visibility api.HealthVisibility) bool {
	return slices.Contains(a.visibilities, visibility)
}

// getHealthAccess decides about the records of a person for every record endpoint.
// It returns ErrProfileNotVisible if the user cannot see the person at all.
func getHealthAccess(ctx context.Context, tx neo4j.ManagedTransaction, userId, personId int) (*healthAccess, error) {
	viewer, err := getViewer(ctx, tx, userId)
	if err != nil {
		return nil, err
	}

	if !viewer.CanSee(int64(personId)) {
		return nil, ErrProfileNotVisible
	}

	access := &healthAccess{viewer: viewer, personId: personId}

	// The person themselves once they have a login, their admins before that. Dying changes nothing.
	if viewer.answersFor(int64(personId)) {
		access.manages = true
		access.visibilities = []api.HealthVisibility{api.Private, api.Close, api.Family}

		return access, nil
	}

	direct, err := areDirectFamily(ctx, tx, userId, personId)
	if err != nil {
		return nil, err
	}

	if direct {
		access.visibilities = []api.HealthVisibility{api.Close, api.Family}

		return access, nil
	}

	// Admins of someone with a login get here too: only kinship counts for them.
	switch _, err = GetCloseFamilyMember(ctx, userId, personId)(tx); {
	case err == nil:
		access.visibilities = []api.HealthVisibility{api.Family}
	case !errors.Is(err, ErrNotFound):
		return nil, err
	}

	return access, nil
}

// areDirectFamily reports whether one is the parent, child, sibling or spouse of the other.
func areDirectFamily(ctx context.Context, tx neo4j.ManagedTransaction, id1, id2 int) (bool, error) {
	result, err := tx.Run(ctx, GetRelationshipCypherQuery, map[string]any{"id1": id1, "id2": id2})
	if err != nil {
		return false, err
	}

	records, err := result.Collect(ctx)

	return len(records) > 0, err
}

// records returns those the user may see, with the events they link to as far as the user may see those.
func (a *healthAccess) records(ctx context.Context, tx neo4j.ManagedTransaction) ([]api.HealthRecord, error) {
	visibilities := []any{}
	for _, visibility := range a.visibilities {
		visibilities = append(visibilities, string(visibility))
	}

	result, err := tx.Run(ctx, GetHealthRecordsCypherQuery, map[string]any{
		paramPersonID: a.personId, "visibilities": visibilities,
	})
	if err != nil {
		return nil, err
	}

	stored, err := result.Collect(ctx)
	if err != nil {
		return nil, err
	}

	records := make([]api.HealthRecord, len(stored))
	termIds, eventIds := []any{}, []any{}
	for i, row := range stored {
		props, _ := row.AsMap()["record"].(map[string]any)
		if invalid := fromMap(props, &records[i]); invalid != nil {
			return nil, invalid
		}
		records[i].Term.Id, _ = row.AsMap()[propTermID].(string)
		termIds = append(termIds, records[i].Term.Id)
		if records[i].EventId != nil {
			eventIds = append(eventIds, *records[i].EventId)
		}
	}

	terms, err := getTerms(ctx, tx, termIds)
	if err != nil {
		return nil, err
	}

	events, err := a.linkableEvents(ctx, tx, eventIds)
	if err != nil {
		return nil, err
	}

	for i := range records {
		records[i].Term = terms[records[i].Term.Id]
		if records[i].EventId != nil && !events[*records[i].EventId] {
			records[i].EventId = nil
		}
	}

	return records, nil
}

// linkableEvents tells which of the events the person takes part in and the user may see.
func (a *healthAccess) linkableEvents(
	ctx context.Context, tx neo4j.ManagedTransaction, ids []any,
) (map[string]bool, error) {
	events, err := getLifeEvents(ctx, tx, ids)
	if err != nil {
		return nil, err
	}

	linkable := map[string]bool{}
	for _, event := range events {
		p := event.participant(int64(a.personId))
		linkable[event.id] = p != nil && p.is(api.Accepted) && event.visibleTo(a.viewer)
	}

	return linkable, nil
}

func (a *healthAccess) record(ctx context.Context, tx neo4j.ManagedTransaction, id string) (*api.HealthRecord, error) {
	records, err := a.records(ctx, tx)
	if err != nil {
		return nil, err
	}

	index := slices.IndexFunc(records, func(r api.HealthRecord) bool { return r.Id == id })
	if index < 0 {
		return nil, ErrNotFound
	}

	return &records[index], nil
}

func (a *healthAccess) checkEvent(ctx context.Context, tx neo4j.ManagedTransaction, id string) error {
	events, err := a.linkableEvents(ctx, tx, []any{id})
	if err != nil {
		return err
	}

	if !events[id] {
		return &InvalidError{Err: errors.New("the person does not take part in this event")}
	}

	return nil
}

func checkTerm(ctx context.Context, tx neo4j.ManagedTransaction, id string) error {
	_, err := getTerm(ctx, tx, id)
	if errors.Is(err, ErrNotFound) {
		return &InvalidError{Err: errors.New("unknown term")}
	}

	return err
}

// requireConsent returns ErrConsentRequired unless the user agreed to health data being stored.
func requireConsent(ctx context.Context, tx neo4j.ManagedTransaction, userId int) error {
	settings, err := readSettings(ctx, tx, GetSettingsCypherQuery, map[string]any{paramUserID: userId})
	if err != nil {
		return err
	}

	if settings.HealthConsentAt == nil {
		return ErrConsentRequired
	}

	return nil
}

// GetHealthRecords returns the *api.HealthRecords of a person that the user may see.
func GetHealthRecords(ctx context.Context, personId, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		access, err := getHealthAccess(ctx, tx, userId, personId)
		if err != nil {
			return nil, err
		}

		records, err := access.records(ctx, tx)
		if err != nil {
			return nil, err
		}

		return &api.HealthRecords{Records: records, CanEdit: access.manages}, nil
	}
}

// CreateHealthRecord returns the new *api.HealthRecord.
func CreateHealthRecord(
	ctx context.Context, personId, userId int, input *api.HealthRecordInput,
) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		access, err := getHealthAccess(ctx, tx, userId, personId)
		if err != nil {
			return nil, err
		}

		if !access.manages {
			return nil, ErrForbidden
		}

		// Makes this conflict with a concurrent claim, consent withdrawal or other new record.
		if _, err = lockPeople(ctx, tx, userId, personId); err != nil {
			return nil, err
		}

		if refused := requireConsent(ctx, tx, userId); refused != nil {
			return nil, refused
		}

		record, err := runSingle(ctx, tx, CountHealthRecordsCypherQuery, map[string]any{paramPersonID: personId})
		if err != nil {
			return nil, err
		}
		if count, _ := record.AsMap()["records"].(int64); count >= maxHealthRecords {
			return nil, &InvalidError{Err: errors.New("a person can have at most 200 health records")}
		}

		if unknown := checkTerm(ctx, tx, input.TermId); unknown != nil {
			return nil, unknown
		}

		if input.EventId != nil {
			if unlinkable := access.checkEvent(ctx, tx, *input.EventId); unlinkable != nil {
				return nil, unlinkable
			}
		}

		id := uuid.NewString()
		props := StructToMap(input)
		delete(props, propTermID)
		if input.Visibility == nil {
			props[propVisibility] = string(api.Private)
		}
		if input.CauseOfDeath == nil {
			props[propCauseOfDeath] = false
		}
		props[paramID] = id
		props[propVersion] = 1
		props["updated_at"] = time.Now().Unix()
		props["updated_by_id"] = userId

		if _, err = runSingle(ctx, tx, CreateHealthRecordCypherQuery, map[string]any{
			paramPersonID: personId, "termId": input.TermId, "props": props,
		}); err != nil {
			return nil, err
		}

		return access.record(ctx, tx, id)
	}
}

// ParseHealthRecordChanges returns the properties to change. Those that are null in the body are nil, which removes them.
func ParseHealthRecordChanges(body []byte) (*api.HealthRecordChanges, map[string]any, error) {
	typed := &api.HealthRecordChanges{}
	if err := json.Unmarshal(body, typed); err != nil {
		return nil, nil, err
	}

	changes, err := parseChanges[api.HealthRecordChanges](body,
		propTermID, "certainty", propCauseOfDeath, propVisibility)

	return typed, changes, err
}

// getManageableRecord returns ErrNotFound if the user may not see the record, and ErrForbidden if they may
// but cannot change it. It locks the people involved.
func getManageableRecord(
	ctx context.Context, tx neo4j.ManagedTransaction, id string, userId int,
) (*healthAccess, *api.HealthRecord, error) {
	found, err := runSingle(ctx, tx, FindHealthRecordCypherQuery, map[string]any{paramID: id})
	if err != nil {
		return nil, nil, err
	}
	personId, _ := found.AsMap()["person"].(int64)
	visibility, _ := found.AsMap()[propVisibility].(string)

	access, err := getHealthAccess(ctx, tx, userId, int(personId))
	if errors.Is(err, ErrProfileNotVisible) {
		return nil, nil, ErrNotFound
	} else if err != nil {
		return nil, nil, err
	}

	if !access.sees(api.HealthVisibility(visibility)) {
		return nil, nil, ErrNotFound
	}

	if !access.manages {
		return nil, nil, ErrForbidden
	}

	if _, err = lockPeople(ctx, tx, userId, access.personId); err != nil {
		return nil, nil, err
	}

	record, err := access.record(ctx, tx, id)

	return access, record, err
}

// UpdateHealthRecord changes the given properties of a record and returns the new *api.HealthRecord.
// It returns a *RecordConflictError if the record is no longer at version.
func UpdateHealthRecord(
	ctx context.Context, id string, userId, version int, changes map[string]any,
) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		access, record, err := getManageableRecord(ctx, tx, id, userId)
		if err != nil {
			return nil, err
		}

		// Hiding a record must not depend on consent.
		onlyHides := len(changes) == 1 && changes[propVisibility] == api.Private
		if refused := requireConsent(ctx, tx, userId); refused != nil && (!onlyHides || !errors.Is(refused, ErrConsentRequired)) {
			return nil, refused
		}

		if record.Version != version {
			return nil, &RecordConflictError{Current: record}
		}

		props := map[string]any{}
		for name, value := range changes {
			switch {
			case name == propTermID:
				termId, _ := value.(string)
				if unknown := checkTerm(ctx, tx, termId); unknown != nil {
					return nil, unknown
				}
				if _, err = runSingle(ctx, tx, SetHealthRecordTermCypherQuery, map[string]any{
					paramID: id, "termId": termId,
				}); err != nil {
					return nil, err
				}

				continue
			case name == propEventID && value != nil:
				eventId, _ := value.(string)
				if unlinkable := access.checkEvent(ctx, tx, eventId); unlinkable != nil {
					return nil, unlinkable
				}
			}
			props[name] = value
		}

		if _, err = runSingle(ctx, tx, UpdateHealthRecordCypherQuery, map[string]any{
			paramID: id, paramUserID: userId, paramChanges: props, paramNow: time.Now().Unix(),
		}); err != nil {
			return nil, err
		}

		return access.record(ctx, tx, id)
	}
}

// DeleteHealthRecord needs no consent: removing data must always be possible.
func DeleteHealthRecord(ctx context.Context, id string, userId, version int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		_, record, err := getManageableRecord(ctx, tx, id, userId)
		if err != nil {
			return nil, err
		}

		if record.Version != version {
			return nil, &RecordConflictError{Current: record}
		}

		_, err = tx.Run(ctx, DeleteHealthRecordCypherQuery, map[string]any{paramID: id})

		return nil, err
	}
}

// unlinkHealthRecords removes the links to events that are deleted.
func unlinkHealthRecords(ctx context.Context, tx neo4j.ManagedTransaction, eventIds []any) error {
	_, err := tx.Run(ctx, UnlinkHealthRecordsCypherQuery, map[string]any{paramIDs: eventIds})

	return err
}
