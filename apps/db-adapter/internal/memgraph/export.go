package memgraph

import (
	"context"
	"fmt"
	"maps"
	"strings"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

// exportFormatVersion changes when the meaning or place of something in the export does.
const (
	exportFormatVersion = 1
	exportEntries       = "entries"
)

// ExportAccount returns the *api.AccountExport of the user. Others only appear in it by name.
func ExportAccount(ctx context.Context, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		viewer, err := getViewer(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		record, err := runSingle(ctx, tx, GetExportProfileCypherQuery, map[string]any{"userId": userId})
		if err != nil {
			return nil, err
		}

		lists, err := exportLists(ctx, tx, userId)
		if err != nil {
			return nil, err
		}

		events, err := lifeEventsOfPeople(ctx, tx, []any{viewer.id}, api.Accepted)
		if err != nil {
			return nil, err
		}

		invites, err := lifeEventsOfPeople(ctx, tx, []any{viewer.id}, api.Pending)
		if err != nil {
			return nil, err
		}

		comments, likes := lists[GetExportCommentsCypherQuery], lists[GetExportLikesCypherQuery]
		visibleRecipes, err := visibleRecipeIds(ctx, tx, userId, comments, likes)
		if err != nil {
			return nil, err
		}

		export := &api.AccountExport{
			FormatVersion:        exportFormatVersion,
			ExportedAt:           time.Now().UTC(),
			Profile:              recordMap(record, "profile"),
			Settings:             recordMap(record, "settings"),
			Relationships:        exportRelationships(lists[GetExportRelationshipsCypherQuery]),
			RelationshipRequests: exportRequests(viewer, lists[GetExportRequestsCypherQuery]),
			Recipes:              exportRecipes(lists[GetExportRecipesCypherQuery]),
			Likes:                exportLikes(likes, visibleRecipes),
			ManagedProfiles:      exportNames(lists[GetManagedProfilesCypherQuery]),
			ProfileAdmins:        exportNames(lists[GetProfileAdminsCypherQuery]),
		}
		// With these anyone could take the profile over or tie it to a login.
		delete(export.Profile, "google_id")
		delete(export.Profile, "invite_code")

		if export.LifeEvents, err = exportLifeEvents(viewer, events); err != nil {
			return nil, err
		}

		if export.EventInvites, err = exportLifeEvents(viewer, invites); err != nil {
			return nil, err
		}

		export.HealthRecords = exportHealthRecords(lists[GetExportHealthRecordsCypherQuery], events)

		export.Comments, err = exportComments(ctx, tx, viewer, comments, visibleRecipes)

		return export, err
	}
}

// exportLists returns the list each query finds about the user, by query.
func exportLists(ctx context.Context, tx neo4j.ManagedTransaction, userId int) (map[string][]any, error) {
	lists := map[string][]any{}
	for query, key := range map[string]string{
		GetExportRelationshipsCypherQuery: exportEntries,
		GetExportCommentsCypherQuery:      exportEntries,
		GetExportRecipesCypherQuery:       exportEntries,
		GetExportLikesCypherQuery:         exportEntries,
		GetExportRequestsCypherQuery:      exportEntries,
		GetExportHealthRecordsCypherQuery: exportEntries,
		GetManagedProfilesCypherQuery:     "managed",
		GetProfileAdminsCypherQuery:       "admins",
	} {
		record, err := runSingle(ctx, tx, query, map[string]any{"userId": userId, "id": userId})
		if err != nil {
			return nil, err
		}
		lists[query] = recordList(record, key)
	}

	return lists, nil
}

// visibleRecipeIds tells which of the commented and liked recipes the user can still see.
func visibleRecipeIds(
	ctx context.Context, tx neo4j.ManagedTransaction, userId int, comments, likes []any,
) (map[int64]bool, error) {
	ids := []any{}
	for _, raw := range comments {
		if entry, _ := raw.(map[string]any); entry[propType] == "CommentedOnRecipe" {
			ids = append(ids, entry["target_id"])
		}
	}
	for _, raw := range likes {
		entry, _ := raw.(map[string]any)
		ids = append(ids, entry["recipe_id"])
	}

	record, err := runSingle(ctx, tx, fmt.Sprintf(GetVisibleRecipesCypherQueryTemplate, MaxCookbookDistance),
		map[string]any{"userId": userId, "recipeIds": ids})
	if err != nil {
		return nil, err
	}

	visible := map[int64]bool{}
	for _, raw := range recordList(record, "ids") {
		if id, ok := raw.(int64); ok {
			visible[id] = true
		}
	}

	return visible, nil
}

func exportRecipes(stored []any) []map[string]any {
	recipes := []map[string]any{}
	for _, raw := range stored {
		entry, _ := raw.(map[string]any)
		props, _ := entry["properties"].(map[string]any)
		recipe := map[string]any{}
		maps.Copy(recipe, props)
		// Both are about other people.
		delete(recipe, "allow_admin_access")
		delete(recipe, "others_said")
		if notes := entry["variation_notes"]; notes != nil {
			recipe["variation_notes"] = notes
		}
		recipes = append(recipes, recipe)
	}

	return recipes
}

func exportLikes(stored []any, visible map[int64]bool) []map[string]any {
	likes := []map[string]any{}
	for _, raw := range stored {
		entry, _ := raw.(map[string]any)
		props, _ := entry["properties"].(map[string]any)
		like := map[string]any{}
		maps.Copy(like, props)
		if id, _ := entry["recipe_id"].(int64); visible[id] {
			like["name"] = entry["name"]
		}
		likes = append(likes, like)
	}

	return likes
}

// exportRequests says that "person" was asked to be the "type" of "of". People the user may not see stay unnamed,
// and whether someone declined is not told, as in the app.
func exportRequests(viewer *Viewer, stored []any) []map[string]any {
	requests := []map[string]any{}
	for _, raw := range stored {
		entry, _ := raw.(map[string]any)
		props, _ := entry["request"].(map[string]any)
		relationship, _ := props["relationship"].(map[string]any)
		request := map[string]any{}
		maps.Copy(request, relationship)
		request[propType] = props[propType]
		request["requested_at"] = props["requested_at"]
		for key, side := range map[string]string{"of": "person1", "person": "person2"} {
			person, _ := entry[side].(map[string]any)
			if id, _ := person["id"].(int64); viewer.CanSee(id) {
				request[key] = fullName(person)
			}
		}
		requests = append(requests, request)
	}

	return requests
}

func recordMap(record *neo4j.Record, key string) map[string]any {
	value, _ := record.Get(key)
	props := map[string]any{}
	stored, _ := value.(map[string]any)
	maps.Copy(props, stored)

	return props
}

func fullName(props map[string]any) string {
	first, _ := props["first_name"].(string)
	last, _ := props["last_name"].(string)

	return strings.TrimSpace(first + " " + last)
}

func exportNames(people []any) []string {
	names := []string{}
	for _, raw := range people {
		props, _ := raw.(map[string]any)
		names = append(names, fullName(props))
	}

	return names
}

func exportRelationships(stored []any) []map[string]any {
	relationships := []map[string]any{}
	for _, raw := range stored {
		entry, _ := raw.(map[string]any)
		relationship := map[string]any{}
		props, _ := entry["properties"].(map[string]any)
		maps.Copy(relationship, props)
		relationType, _ := entry[propType].(string)
		relationship[propType] = strings.ToLower(relationType)
		relationship["name"] = fullName(entry)
		relationships = append(relationships, relationship)
	}

	return relationships
}

func exportLifeEvents(viewer *Viewer, events []*lifeEvent) ([]map[string]any, error) {
	exported := []map[string]any{}
	for _, event := range events {
		shown, err := event.toAPI(viewer)
		if err != nil {
			return nil, err
		}

		others := []string{}
		for _, p := range shown.Participants {
			if p.Status == api.Accepted && !p.IsMe && !p.Person.Hidden {
				others = append(others, fullName(map[string]any{
					"first_name": *p.Person.FirstName, "last_name": *p.Person.LastName,
				}))
			}
		}

		data := maps.Clone(event.props)
		for _, internal := range []string{"id", propVersion, "participants_rev", "created_by_id", "updated_by_id"} {
			delete(data, internal)
		}
		data["participants"] = others
		exported = append(exported, data)
	}

	return exported, nil
}

// exportHealthRecords describes the linked event, as its id means nothing outside of the app.
func exportHealthRecords(stored []any, events []*lifeEvent) []map[string]any {
	records := []map[string]any{}
	for _, raw := range stored {
		entry, _ := raw.(map[string]any)
		props, _ := entry["properties"].(map[string]any)
		record := map[string]any{propCategory: entry[propCategory], "names": entry["names"]}
		maps.Copy(record, props)
		for _, event := range events {
			if event.id == record[propEventID] {
				record["life_event"] = map[string]any{
					"description": event.props["description"], "from": event.props["from"],
				}
			}
		}
		for _, internal := range []string{paramID, propVersion, "updated_by_id", propEventID} {
			delete(record, internal)
		}
		records = append(records, record)
	}

	return records
}

// exportComments says what each comment is on, as far as the user may still see that.
func exportComments(
	ctx context.Context, tx neo4j.ManagedTransaction, viewer *Viewer, comments []any, visibleRecipes map[int64]bool,
) ([]map[string]any, error) {
	eventIds := []any{}
	for _, raw := range comments {
		entry, _ := raw.(map[string]any)
		if entry[propType] == "CommentedOnEvent" {
			eventIds = append(eventIds, entry["event_id"])
		}
	}

	events, err := getLifeEvents(ctx, tx, eventIds)
	if err != nil {
		return nil, err
	}

	visibleEvents := map[string]bool{}
	for _, event := range events {
		visibleEvents[event.id] = event.visibleTo(viewer)
	}

	exported := []map[string]any{}
	for _, raw := range comments {
		entry, _ := raw.(map[string]any)
		comment := map[string]any{paramMessage: entry[paramMessage], "sent_at": unixSeconds(entry["sent_at"])}
		if entry["edited"] != nil {
			comment["edited"] = unixSeconds(entry["edited"])
		}

		switch entry[propType] {
		case profileComment:
			comment["on"] = "profile"
			if id, _ := entry["target_id"].(int64); viewer.CanSee(id) {
				comment["name"] = fullName(entry)
			}
		case "CommentedOnRecipe":
			comment["on"] = "recipe"
			if id, _ := entry["target_id"].(int64); visibleRecipes[id] {
				comment["name"] = entry["name"]
			}
		default:
			comment["on"] = "life_event"
			if id, _ := entry["event_id"].(string); visibleEvents[id] {
				comment["name"] = entry["description"]
				comment["date"] = entry["from"]
			}
		}
		exported = append(exported, comment)
	}

	return exported, nil
}
