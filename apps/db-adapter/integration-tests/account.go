package integration_tests

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const (
	keyMessage    = "message"
	keyRecipe     = "recipe"
	keyName       = "name"
	keyPerson     = "person"
	keyInviteCode = "invite_code"
	keyFirstName  = "first_name"
	siblingName   = "sibling Test"
)

func (f *family) admin(t *testing.T, method string, userId, personId, adminId, wantStatus int) {
	t.Helper()

	f.call(t, method, fmt.Sprintf("/admin/%d/%d", personId, adminId), userId, wantStatus, nil, nil)
}

func (f *family) person(t *testing.T, method string, userId, personId, wantStatus int) {
	t.Helper()

	f.call(t, method, fmt.Sprintf("/person/%d", personId), userId, wantStatus, nil, nil)
}

func (f *family) hardDelete(t *testing.T, userId, personId, wantStatus int) {
	t.Helper()

	f.call(t, http.MethodDelete, fmt.Sprintf("/person/%d/hard-delete", personId), userId, wantStatus, nil, nil)
}

func (f *family) recipe(t *testing.T, userId int, name string) int {
	t.Helper()

	body := f.post(t, f.url("/person/%d/recipes", userId), userId, map[string]any{
		keyRecipe: map[string]any{keyName: name, keyDescription: name + " text"}, keyRelationship: map[string]any{},
	})

	return int(body[keyRecipe].(map[string]any)["Id"].(float64))
}

func (f *family) like(t *testing.T, userId, recipeId int) {
	t.Helper()

	f.post(t, f.url("/recipe/%d/relationship", recipeId), userId, map[string]any{
		keyRelationship: map[string]any{"like_it": true},
	})
}

func (f *family) managed(t *testing.T, userId int) map[int]api.Admin {
	t.Helper()

	var found struct {
		Managed []api.Admin `json:"managed"`
	}
	f.call(t, http.MethodGet, "/managed_profiles", userId, http.StatusOK, nil, &found)

	profiles := map[int]api.Admin{}
	for _, profile := range found.Managed {
		profiles[*profile.Id] = profile
	}

	return profiles
}

func (f *family) admins(t *testing.T, personId int) []int {
	t.Helper()

	var found struct {
		Admins []api.Admin `json:"admins"`
	}
	f.call(t, http.MethodGet, fmt.Sprintf("/admin/%d", personId), personId, http.StatusOK, nil, &found)

	ids := []int{}
	for _, admin := range found.Admins {
		ids = append(ids, *admin.Id)
	}

	return ids
}

// testOwnerRules checks what admins may no longer do once someone has a login.
func testOwnerRules(t *testing.T, f *family) {
	owner := f.login(t, "owner")
	f.relate(t, f.me, owner, "sibling")
	other := f.login(t, "other-admin")
	f.relate(t, f.me, other, "sibling")
	f.admin(t, http.MethodPost, owner, owner, f.me, http.StatusOK)

	// The admin may edit, but neither add admins nor delete.
	f.call(t, http.MethodPatch, fmt.Sprintf("/person/%d", owner), f.me, http.StatusOK,
		map[string]any{keyFirstName: "Edited"}, nil)
	f.admin(t, http.MethodPost, f.me, owner, other, http.StatusForbidden)
	f.person(t, http.MethodDelete, f.me, owner, http.StatusForbidden)
	f.hardDelete(t, f.me, owner, http.StatusForbidden)
	f.admin(t, http.MethodPost, other, owner, other, http.StatusUnauthorized)

	// A soft deleted person has another label, the rule holds for them too.
	f.person(t, http.MethodDelete, owner, owner, http.StatusOK)
	f.hardDelete(t, f.me, owner, http.StatusForbidden)
	f.admin(t, http.MethodPost, f.me, owner, other, http.StatusForbidden)
	f.hardDelete(t, owner, owner, http.StatusOK)

	// Giving up the own role is always possible.
	f.admin(t, http.MethodPost, f.sibling, f.sibling, f.me, http.StatusOK)
	require.True(t, *f.managed(t, f.me)[f.sibling].HasLogin)
	f.admin(t, http.MethodDelete, f.me, f.sibling, f.me, http.StatusOK)
	require.NotContains(t, f.admins(t, f.sibling), f.me)
}

// testNewAdmins checks who can be made an admin of a profile without a login.
func testNewAdmins(t *testing.T, f *family) {
	child := f.relative(t, f.me, "child", "child")
	stranger := f.login(t, "stranger")

	f.admin(t, http.MethodPost, f.me, f.partner, child, http.StatusBadRequest)
	f.admin(t, http.MethodPost, f.me, f.partner, stranger, http.StatusForbidden)
	f.admin(t, http.MethodPost, f.me, f.partner, nobody, http.StatusForbidden)
	f.admin(t, http.MethodPost, stranger, f.partner, stranger, http.StatusUnauthorized)

	before := f.managed(t, f.me)[f.partner]
	require.False(t, *before.HasLogin)
	require.False(t, *before.HasOtherAdmin)
	f.admin(t, http.MethodPost, f.me, f.partner, f.sibling, http.StatusOK)
	require.True(t, *f.managed(t, f.me)[f.partner].HasOtherAdmin)

	var tree struct {
		People []api.OptimizedPersonNode `json:"people"`
	}
	f.call(t, http.MethodGet, "/family-tree-with-spouses", f.me, http.StatusOK, nil, &tree)
	logins := map[int]bool{}
	for _, person := range tree.People {
		logins[*person.Id] = *person.HasLogin
	}
	require.True(t, logins[f.sibling])
	require.False(t, logins[f.partner])

	// A living profile is not hard deleted, and not reported as such.
	f.hardDelete(t, f.me, child, http.StatusConflict)
	f.person(t, http.MethodGet, f.me, child, http.StatusOK)

	// Without a login, admins may still delete for good.
	f.person(t, http.MethodDelete, f.me, child, http.StatusOK)
	f.hardDelete(t, f.me, child, http.StatusOK)
}

// testAdminRemoval checks who can take an admin role away.
func testAdminRemoval(t *testing.T, f *family) {
	second := f.login(t, "second-admin")
	f.relate(t, f.me, second, "sibling")
	f.relate(t, f.sibling, second, "sibling")
	f.admin(t, http.MethodPost, f.sibling, f.sibling, f.me, http.StatusOK)
	f.admin(t, http.MethodPost, f.sibling, f.sibling, second, http.StatusOK)

	f.admin(t, http.MethodDelete, f.me, f.sibling, second, http.StatusForbidden)
	f.admin(t, http.MethodDelete, f.outsider, f.sibling, second, http.StatusUnauthorized)
	f.admin(t, http.MethodDelete, f.sibling, f.sibling, second, http.StatusOK)
	require.ElementsMatch(t, []int{f.me}, f.admins(t, f.sibling))

	// Without a login, admins decide among themselves, until someone claims the profile.
	child := f.relative(t, f.me, "claimed", "child")
	f.admin(t, http.MethodPost, f.me, child, second, http.StatusOK)
	f.admin(t, http.MethodPost, f.me, child, f.sibling, http.StatusOK)
	f.admin(t, http.MethodDelete, second, child, f.sibling, http.StatusOK)

	code := uuid.NewString()
	f.call(t, http.MethodPatch, fmt.Sprintf("/person/%d", child), f.me, http.StatusOK,
		map[string]any{keyInviteCode: code}, nil)
	f.call(t, http.MethodPatch, "/person/google/"+uuid.NewString(), 0, http.StatusOK,
		map[string]any{keyPerson: map[string]any{}, keyInviteCode: code}, nil)

	f.admin(t, http.MethodDelete, f.me, child, second, http.StatusForbidden)
	f.admin(t, http.MethodDelete, second, child, second, http.StatusOK)
	f.admin(t, http.MethodDelete, child, child, f.me, http.StatusOK)
	require.Empty(t, f.admins(t, child))
}

func testAccountDeletion(t *testing.T, f *family) {
	handedOver := f.relative(t, f.me, "handed-over", "child")
	f.admin(t, http.MethodPost, f.me, handedOver, f.sibling, http.StatusOK)
	niece := f.relative(t, f.sibling, "niece", "child")
	f.admin(t, http.MethodPost, f.sibling, f.sibling, f.me, http.StatusOK)

	shared := f.createEvent(t, f.sibling)
	f.answer(t, shared.Id, f.sibling, f.sibling, http.StatusOK, true)
	alone := f.createEvent(t)

	sharedRecipe := f.recipe(t, f.me, "shared")
	f.like(t, f.sibling, sharedRecipe)
	aloneRecipe := f.recipe(t, f.me, "alone")
	removedRecipe := f.recipe(t, f.me, "removed")
	f.call(t, http.MethodDelete, fmt.Sprintf("/recipe/%d", removedRecipe), f.me, http.StatusOK, nil, nil)
	siblingRecipe := f.recipe(t, f.sibling, "sibling-recipe")
	variation := f.post(t, f.url("/recipe/%d/variation", siblingRecipe), f.me, map[string]any{
		keyRecipe: map[string]any{keyName: "variation"},
	})
	variationId := int(variation[keyRecipe].(map[string]any)["Id"].(float64))
	f.like(t, f.sibling, variationId)

	hello := map[string]any{keyMessage: "Hello"}
	f.post(t, f.url("/comment/%d", f.sibling), f.me, hello)
	f.post(t, f.url("/life-event/%s/comment", shared.Id), f.me, hello)
	f.post(t, f.url("/recipe/%d/comment", siblingRecipe), f.me, hello)
	f.post(t, f.url("/recipe/%d/comment", siblingRecipe), f.sibling, hello)

	// One request of mine about people other than me.
	outsiderChild := f.relative(t, f.outsider, "outsider-child", "child")
	f.connect(t, f.me, handedOver, outsiderChild, http.StatusAccepted, "sibling")
	require.Len(t, f.requests(t, f.outsider), 1)

	f.call(t, http.MethodPatch, "/settings", f.me, http.StatusOK, map[string]any{themeKey: darkTheme}, nil)

	var deleted api.DeletedContent
	f.call(t, http.MethodDelete, "/account", f.me, http.StatusOK, nil, &deleted)
	require.ElementsMatch(t, []string{alone.Id}, deleted.DeletedLifeEvents)
	require.ElementsMatch(t, []int{aloneRecipe, removedRecipe}, deleted.DeletedRecipes)

	f.call(t, http.MethodDelete, "/account", f.me, http.StatusNotFound, nil, nil)

	require.Len(t, f.getEvent(t, shared.Id, f.sibling).Participants, 1)
	require.Zero(t, f.getEvent(t, shared.Id, f.sibling).CommentCount)
	require.Empty(t, f.requests(t, f.outsider))
	require.NotContains(t, f.admins(t, f.sibling), f.me)
	require.ElementsMatch(t, []int{f.sibling}, f.admins(t, niece))
	require.ElementsMatch(t, []int{f.sibling}, f.admins(t, handedOver))
	f.person(t, http.MethodGet, f.sibling, niece, http.StatusOK)

	var comments struct {
		Comments []any `json:"comments"`
	}
	f.call(t, http.MethodGet, fmt.Sprintf("/comment/%d", f.sibling), f.sibling, http.StatusOK, nil, &comments)
	require.Empty(t, comments.Comments)
	f.call(t, http.MethodGet, fmt.Sprintf("/recipe/%d/comment", siblingRecipe), f.sibling, http.StatusOK, nil, &comments)
	require.Len(t, comments.Comments, 1)

	testAuthorless(t, f, sharedRecipe, siblingRecipe, variationId)
	testLastLike(t, f, sharedRecipe)
	testDeletedSession(t, f, shared.Id, siblingRecipe)
}

// testAuthorless checks that recipes without their creator can still be seen wherever recipes are listed.
func testAuthorless(t *testing.T, f *family, sharedRecipe, original, variation int) {
	t.Helper()

	var found struct {
		CanEdit bool `json:"can_edit"`
	}
	f.call(t, http.MethodGet, fmt.Sprintf("/recipe/%d", sharedRecipe), f.sibling, http.StatusOK, nil, &found)
	require.False(t, found.CanEdit)

	for _, path := range []string{fmt.Sprintf("/person/%d/recipes", f.sibling), "/cookbook?distance=3"} {
		var list struct {
			Entries []any `json:"entries"`
		}
		f.call(t, http.MethodGet, path, f.sibling, http.StatusOK, nil, &list)
		entry := entryForRecipe(list.Entries, sharedRecipe)
		require.NotNil(t, entry, path)
		require.Equal(t, false, entry["can_edit"], path)
	}

	var variations struct {
		Variations []map[string]any `json:"variations"`
	}
	f.call(t, http.MethodGet, fmt.Sprintf("/recipe/%d/variations", original), f.sibling, http.StatusOK, nil, &variations)
	require.Len(t, variations.Variations, 1)
	require.Nil(t, variations.Variations[0]["creator"])
	require.EqualValues(t, variation, variations.Variations[0]["variation"].(map[string]any)["Id"])
}

// testLastLike checks that a recipe without an author goes with the last person connected to it.
func testLastLike(t *testing.T, f *family, recipeId int) {
	t.Helper()

	second := f.login(t, "second-liker")
	f.relate(t, f.sibling, second, "sibling")
	f.like(t, second, recipeId)

	unlike := func(userId int) map[string]any {
		var response map[string]any
		f.call(t, http.MethodDelete, fmt.Sprintf("/recipe/%d/relationship?personId=%d", recipeId, userId),
			userId, http.StatusOK, nil, &response)

		return response
	}

	require.NotContains(t, unlike(second), "deleted_recipe")
	f.call(t, http.MethodGet, fmt.Sprintf("/recipe/%d", recipeId), f.sibling, http.StatusOK, nil, nil)
	require.EqualValues(t, recipeId, unlike(f.sibling)["deleted_recipe"])
	f.call(t, http.MethodGet, fmt.Sprintf("/recipe/%d", recipeId), f.sibling, http.StatusUnauthorized, nil, nil)
}

// testDeletedSession checks that requests still made as a deleted user change nothing.
func testDeletedSession(t *testing.T, f *family, eventId string, recipeId int) {
	t.Helper()

	person := personPayload("ghost")
	event := map[string]any{keyEvent: map[string]any{}}
	message := map[string]any{keyMessage: "Boo"}
	for _, request := range []struct {
		payload      any
		method, path string
		status       int
	}{
		{map[string]any{themeKey: darkTheme}, http.MethodPatch, "/settings", http.StatusNotFound},
		{person, http.MethodPost, "/person", http.StatusNotFound},
		{map[string]any{keyFirstName: "Ghost"}, http.MethodPatch, fmt.Sprintf("/person/%d", f.me), http.StatusNotFound},
		{event, http.MethodPost, fmt.Sprintf("/person/%d/life-events", f.me), http.StatusNotFound},
		{message, http.MethodPost, "/life-event/" + eventId + "/comment", http.StatusNotFound},
		{message, http.MethodPost, fmt.Sprintf("/comment/%d", f.sibling), http.StatusNotFound},
		{
			map[string]any{keyRecipe: map[string]any{keyName: "ghost"}}, http.MethodPost,
			fmt.Sprintf("/person/%d/recipes", f.me), http.StatusNotFound,
		},
		{message, http.MethodPost, fmt.Sprintf("/recipe/%d/comment", recipeId), http.StatusUnauthorized},
		{nil, http.MethodGet, "/account/export", http.StatusNotFound},
	} {
		f.call(t, request.method, request.path, f.me, request.status, request.payload, nil)
	}
}

// addExportExtras adds what must be left out or unnamed, and what is exported besides the basics.
func (f *family) addExportExtras(t *testing.T, mine, theirs int) {
	t.Helper()

	f.call(t, http.MethodPatch, fmt.Sprintf("/recipe/%d", mine), f.me, http.StatusOK,
		map[string]any{"others_said": []any{map[string]any{keyName: "Aunt", "said": "too sweet"}}}, nil)
	f.post(t, f.url("/recipe/%d/variation", theirs), f.me, map[string]any{
		keyRecipe: map[string]any{keyName: "my-variation"}, "variation_notes": "less sugar",
	})
	gone := f.recipe(t, f.sibling, "gone-recipe")
	f.like(t, f.me, gone)
	f.post(t, f.url("/recipe/%d/comment", gone), f.me, map[string]any{keyMessage: "was good"})
	f.call(t, http.MethodDelete, fmt.Sprintf("/recipe/%d", gone), f.sibling, http.StatusOK, nil, nil)

	stranger := f.login(t, "secretstranger")
	f.connect(t, f.me, f.me, stranger, http.StatusAccepted, "sibling")
	invited := &api.LifeEvent{}
	f.call(t, http.MethodPost, fmt.Sprintf("/person/%d/life-events", f.sibling), f.sibling, http.StatusOK, map[string]any{
		keyEvent: map[string]any{keyDescription: "Unanswered"}, keyParticipants: []int{f.me},
	}, invited)
}

// testExport checks that the download has the own data and nothing of others but names.
func testExport(t *testing.T, f *family) {
	secret := f.relative(t, f.sibling, "secretspouse", "spouse")
	require.Equal(t, http.StatusOK, f.send(t, http.MethodPatch,
		f.url("/relationship/%d/%d", f.me, f.partner), f.me,
		map[string]any{keyRelationship: map[string]any{"notes": "our wedding"}}))

	shared := f.createEvent(t, f.sibling)
	f.answer(t, shared.Id, f.sibling, f.sibling, http.StatusOK, true)
	f.tag(t, shared.Id, f.sibling, http.StatusOK, secret)

	mine := f.recipe(t, f.me, "my-recipe")
	theirs := f.recipe(t, f.sibling, "their-recipe")
	f.like(t, f.me, theirs)

	f.post(t, f.url("/comment/%d", f.sibling), f.me, map[string]any{keyMessage: "my words"})
	f.post(t, f.url("/comment/%d", f.me), f.sibling, map[string]any{keyMessage: "their words"})
	f.post(t, f.url("/life-event/%s/comment", shared.Id), f.me, map[string]any{keyMessage: "on the lake"})
	f.post(t, f.url("/recipe/%d/comment", theirs), f.me, map[string]any{keyMessage: "tasty"})
	f.admin(t, http.MethodPost, f.me, f.me, f.sibling, http.StatusOK)
	f.call(t, http.MethodPatch, "/settings", f.me, http.StatusOK, map[string]any{themeKey: darkTheme}, nil)

	f.addExportExtras(t, mine, theirs)

	var export api.AccountExport
	f.call(t, http.MethodGet, "/account/export", f.me, http.StatusOK, nil, &export)

	require.Equal(t, 1, export.FormatVersion)
	require.Equal(t, "me@example.com", export.Profile["email"])
	require.NotContains(t, export.Profile, "google_id")
	require.NotContains(t, export.Profile, keyInviteCode)
	require.Equal(t, darkTheme, export.Settings[themeKey])
	require.ElementsMatch(t, []string{"partner Test"}, export.ManagedProfiles)
	require.ElementsMatch(t, []string{siblingName}, export.ProfileAdmins)
	require.Len(t, export.Relationships, 2)

	require.Len(t, export.LifeEvents, 1)
	require.Equal(t, "Lake holiday", export.LifeEvents[0][keyDescription])
	require.Equal(t, []any{siblingName}, export.LifeEvents[0]["participants"], "the spouse stays hidden")

	require.Len(t, export.Recipes, 2)
	require.Equal(t, "my-recipe", export.Recipes[0][keyName])
	require.NotContains(t, export.Recipes[0], "others_said")
	require.Equal(t, "less sugar", export.Recipes[1]["variation_notes"])

	liked := []any{}
	for _, like := range export.Likes {
		liked = append(liked, like[keyName])
	}
	require.Contains(t, liked, "their-recipe")
	require.Contains(t, liked, nil, "the deleted one is not named")
	require.NotContains(t, liked, "gone-recipe")

	on := []string{}
	for _, comment := range export.Comments {
		on = append(on, fmt.Sprint(comment["on"], " ", comment[keyName]))
	}
	require.ElementsMatch(t, []string{
		"profile " + siblingName, "life_event Lake holiday", "recipe their-recipe", "recipe <nil>",
	}, on)

	require.Len(t, export.RelationshipRequests, 1)
	require.Equal(t, "sibling", export.RelationshipRequests[0][keyType])
	require.Equal(t, "me Test", export.RelationshipRequests[0]["of"])
	require.NotContains(t, export.RelationshipRequests[0], keyPerson, "a stranger is not named")
	require.Len(t, export.EventInvites, 1)
	require.Equal(t, "Unanswered", export.EventInvites[0][keyDescription])

	encoded, err := json.Marshal(export)
	require.NoError(t, err)
	text := string(encoded)
	require.Contains(t, text, "our wedding")
	for _, private := range []string{"sibling@example.com", "their words", "their-recipe text", "secretspouse",
		"secretstranger", "gone-recipe", "too sweet"} {
		require.NotContains(t, text, private)
	}

	// Someone else's export does not carry my data.
	f.call(t, http.MethodGet, "/account/export", f.outsider, http.StatusOK, nil, &export)
	require.Empty(t, export.LifeEvents)
	require.Empty(t, export.Comments)
	f.call(t, http.MethodGet, "/account/export", nobody, http.StatusNotFound, nil, nil)
}
