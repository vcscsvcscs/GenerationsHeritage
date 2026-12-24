package memgraph

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// profileComment is the relationship type of a comment on a profile.
const profileComment = "Comment"

// CommentTarget is something people can leave one comment each on.
type CommentTarget struct {
	id any
	// pattern, condition and relationship are fixed query parts, never user input.
	pattern, condition, relationship string
}

// ProfileComments targets a person's profile.
func ProfileComments(personId int) CommentTarget {
	return CommentTarget{
		id: int64(personId), pattern: "(target:Person)", condition: "id(target) = $targetId", relationship: profileComment,
	}
}

// LifeEventComments targets a life event.
func LifeEventComments(eventId string) CommentTarget {
	return CommentTarget{
		id: eventId, pattern: "(target:LifeEvent)", condition: "target.id = $targetId", relationship: "CommentedOnEvent",
	}
}

// query fills the placeholders of a comment query: the target pattern, its condition and the relationship type.
func (t *CommentTarget) query(template string) string {
	return fmt.Sprintf(template, t.pattern, t.condition, t.relationship)
}

// authorize checks that the user may see the target, and so read and write comments on it.
// It returns the ids of the accepted participants if the target is a life event.
func (t *CommentTarget) authorize(
	ctx context.Context, tx neo4j.ManagedTransaction, viewer *Viewer,
) (map[int64]bool, error) {
	if personId, ok := t.id.(int64); ok {
		if !viewer.CanSee(personId) {
			return nil, ErrProfileNotVisible
		}

		return nil, nil
	}

	event, err := getLifeEvent(ctx, tx, viewer, t.id.(string))
	if err != nil {
		return nil, err
	}

	wereThere := map[int64]bool{}
	for i := range event.participants {
		if event.participants[i].is(api.Accepted) {
			wereThere[event.participants[i].id] = true
		}
	}

	return wereThere, nil
}

// GetComments returns api.CommentEntries, with commenters the user cannot see left anonymous.
func GetComments(ctx context.Context, target CommentTarget, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		return readComments(ctx, tx, &target, userId)
	}
}

func readComments(
	ctx context.Context, tx neo4j.ManagedTransaction, target *CommentTarget, userId int,
) (*api.CommentEntries, error) {
	viewer, err := getViewer(ctx, tx, userId)
	if err != nil {
		return nil, err
	}

	wereThere, err := target.authorize(ctx, tx, viewer)
	if err != nil {
		return nil, err
	}

	record, err := runSingle(ctx, tx, target.query(getCommentsCypherTemplate), map[string]any{"targetId": target.id})
	if err != nil {
		return nil, err
	}

	entries := &api.CommentEntries{Comments: []api.CommentEntry{}}
	for _, raw := range recordList(record, "comments") {
		props, _ := raw.(map[string]any)
		entries.Comments = append(entries.Comments, commentEntry(viewer, props, wereThere))
	}

	slices.SortStableFunc(entries.Comments, func(a, b api.CommentEntry) int { return cmp.Compare(a.SentAt, b.SentAt) })

	return entries, nil
}

// unixSeconds also reads the dates of comments written before they were stored as unix timestamps.
func unixSeconds(stored any) int {
	switch value := stored.(type) {
	case int64:
		return int(value)
	case time.Time:
		return int(value.Unix())
	case dbtype.LocalDateTime:
		return int(value.Time().Unix())
	case string:
		if parsed, err := time.Parse(time.RFC3339, value); err == nil {
			return int(parsed.Unix())
		}
	}

	return 0
}

func commentEntry(viewer *Viewer, props map[string]any, wereThere map[int64]bool) api.CommentEntry {
	commenter := personFromMap(props)
	key, _ := props[paramKey].(string)
	message, _ := props[paramMessage].(string)

	entry := api.CommentEntry{
		Id:        key,
		IsMine:    commenter.id == viewer.id,
		Message:   message,
		SentAt:    unixSeconds(props["sent_at"]),
		Commenter: viewer.show(&commenter),
	}
	if props["edited"] != nil {
		value := unixSeconds(props["edited"])
		entry.Edited = &value
	}
	if wereThere != nil {
		value := wereThere[commenter.id]
		entry.WasThere = &value
	}

	return entry
}

// WriteComment adds the user's comment, replacing an earlier one.
func WriteComment(ctx context.Context, target CommentTarget, userId int, message string) neo4j.ManagedTransactionWork {
	return changeComment(ctx, &target, commentCypherTemplate, userId, message)
}

// EditComment changes the user's comment. It returns ErrNotFound if there is none.
func EditComment(ctx context.Context, target CommentTarget, userId int, message string) neo4j.ManagedTransactionWork {
	return changeComment(ctx, &target, editCommentCypherTemplate, userId, message)
}

func changeComment(
	ctx context.Context, target *CommentTarget, template string, userId int, message string,
) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		if _, err = target.authorize(ctx, tx, viewer); err != nil {
			return nil, err
		}

		if _, err = runSingle(ctx, tx, target.query(template), map[string]any{
			"userId":     userId,
			"targetId":   target.id,
			paramKey:     uuid.NewString(),
			paramMessage: message,
			paramNow:     time.Now().Unix(),
		}); err != nil {
			return nil, err
		}

		entries, err := readComments(ctx, tx, target, userId)
		if err != nil {
			return nil, err
		}

		for i := range entries.Comments {
			if entries.Comments[i].IsMine {
				return entries.Comments[i], nil
			}
		}

		return nil, ErrNotFound
	}
}

// DeleteComment removes the user's own comment, even if they can no longer see what it is on.
// It returns ErrNotFound if there is none.
func DeleteComment(ctx context.Context, target CommentTarget, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		_, err := runSingle(ctx, tx, target.query(deleteCommentCypherTemplate), map[string]any{
			"userId":   userId,
			"targetId": target.id,
		})

		return nil, err
	}
}
