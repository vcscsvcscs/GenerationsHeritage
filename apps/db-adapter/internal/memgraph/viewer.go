package memgraph

import (
	"context"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// Viewer is what a user is allowed to see and do, read once per transaction.
type Viewer struct {
	visible map[int64]bool
	// managed maps the profiles the user is admin of to whether that person has their own login.
	managed map[int64]bool
	id      int64
}

// person is the part of a Person that is shown next to events and comments.
type person struct {
	firstName, lastName, profilePicture string
	id                                  int64
	hasLogin                            bool
}

func personFromMap(props map[string]any) person {
	id, _ := props["id"].(int64)
	first, _ := props["first_name"].(string)
	last, _ := props["last_name"].(string)
	picture, _ := props["profile_picture"].(string)
	hasLogin, _ := props["has_login"].(bool)

	return person{id: id, firstName: first, lastName: last, profilePicture: picture, hasLogin: hasLogin}
}

// getViewer returns ErrNotFound if the user does not exist or was deleted.
func getViewer(ctx context.Context, tx neo4j.ManagedTransaction, userId int) (*Viewer, error) {
	record, err := runSingle(ctx, tx, GetViewerCypherQuery, map[string]any{"id": userId})
	if err != nil {
		return nil, err
	}

	viewer := &Viewer{id: int64(userId), visible: map[int64]bool{}, managed: map[int64]bool{}}
	for _, id := range recordList(record, "visible") {
		if id, ok := id.(int64); ok {
			viewer.visible[id] = true
		}
	}

	for _, raw := range recordList(record, "managed") {
		profile, _ := raw.(map[string]any)
		if id, ok := profile["id"].(int64); ok {
			hasLogin, _ := profile["has_login"].(bool)
			viewer.managed[id] = hasLogin
		}
	}

	return viewer, nil
}

// CanSee reports whether the user may see the person's profile.
func (v *Viewer) CanSee(id int64) bool {
	return id == v.id || v.visible[id] || v.manages(id)
}

// manages reports whether the user is the person or an admin of their profile.
func (v *Viewer) manages(id int64) bool {
	_, managed := v.managed[id]

	return id == v.id || managed
}

// answersFor reports whether the user may accept invites for the person.
// Someone with their own login always answers for themselves.
func (v *Viewer) answersFor(id int64) bool {
	hasLogin, managed := v.managed[id]

	return id == v.id || (managed && !hasLogin)
}

// show returns the person as the user may see them, leaving out everything for people they cannot see.
func (v *Viewer) show(p *person) api.EventPerson {
	if !v.CanSee(p.id) {
		return api.EventPerson{Hidden: true}
	}

	return p.toAPI()
}

func (p *person) toAPI() api.EventPerson {
	id := int(p.id)
	shown := api.EventPerson{Id: &id, FirstName: &p.firstName, LastName: &p.lastName}
	if p.profilePicture != "" {
		shown.ProfilePicture = &p.profilePicture
	}

	return shown
}

// runSingle runs a query that returns one record. It returns ErrNotFound if there is none.
func runSingle(
	ctx context.Context, tx neo4j.ManagedTransaction, query string, params map[string]any,
) (*neo4j.Record, error) {
	result, err := tx.Run(ctx, query, params)
	if err != nil {
		return nil, err
	}

	return singleOrNotFound(ctx, result)
}

func recordList(record *neo4j.Record, key string) []any {
	value, _ := record.Get(key)
	list, _ := value.([]any)

	return list
}
