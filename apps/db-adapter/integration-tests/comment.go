package integration_tests

import (
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
)

// commentFlow exercises writing, editing and deleting one comment by userId at url.
func commentFlow(t *testing.T, client *http.Client, url string, userId int) {
	t.Helper()

	message := []byte(`{"message": " First memory "}`)
	edited := []byte(`{"message": "Better memory"}`)

	status, _ := doJSON(t, client, http.MethodPatch, url, userId, edited)
	require.Equal(t, http.StatusNotFound, status, "editing must not create a comment")

	status, _ = doJSON(t, client, http.MethodPost, url, userId, []byte(`{"message": " "}`))
	require.Equal(t, http.StatusBadRequest, status)

	status, body := doJSON(t, client, http.MethodPost, url, userId, message)
	require.Equal(t, http.StatusOK, status, body)
	require.Equal(t, "First memory", body["message"])
	require.Equal(t, true, body["is_mine"])
	require.NotEmpty(t, body["id"])
	require.NotContains(t, body, "edited")
	requireUnixSeconds(t, body["sent_at"])

	status, body = doJSON(t, client, http.MethodPatch, url, userId, edited)
	require.Equal(t, http.StatusOK, status)
	requireUnixSeconds(t, body["edited"])

	status, body = doJSON(t, client, http.MethodPost, url, userId, message)
	require.Equal(t, http.StatusOK, status)
	require.NotContains(t, body, "edited", "a replaced comment is not an edited one")

	status, body = doJSON(t, client, http.MethodGet, url, userId, nil)
	require.Equal(t, http.StatusOK, status)
	require.Len(t, body["comments"], 1, "everyone has one comment")

	status, _ = doJSON(t, client, http.MethodDelete, url, userId, nil)
	require.Equal(t, http.StatusOK, status)
	status, _ = doJSON(t, client, http.MethodDelete, url, userId, nil)
	require.Equal(t, http.StatusNotFound, status)
}

func ProfileCommentsTest(uri string, client *http.Client) func(t *testing.T) {
	return func(t *testing.T) {
		f := newFamily(t, uri, client)
		url := f.url("/comment/%d", f.partner)

		commentFlow(t, client, url, f.me)

		status, _ := doJSON(t, client, http.MethodPost, url, f.outsider, []byte(`{"message": "Hi"}`))
		require.Equal(t, http.StatusUnauthorized, status)
		status, _ = doJSON(t, client, http.MethodGet, url, f.outsider, nil)
		require.Equal(t, http.StatusUnauthorized, status)

		t.Run("survive relationship changes", func(t *testing.T) {
			status, _ := doJSON(t, client, http.MethodPost, url, f.me, []byte(`{"message": "Hi"}`))
			require.Equal(t, http.StatusOK, status)

			relationship := f.url("/relationship/%d/%d", f.me, f.partner)
			status = f.send(t, http.MethodPatch, relationship, f.me, map[string]any{keyRelationship: map[string]any{"notes": "x"}})
			require.Equal(t, http.StatusOK, status)
			status = f.send(t, http.MethodDelete, relationship, f.me, nil)
			require.Equal(t, http.StatusOK, status)

			// still visible, because the profile is managed by the user
			status, body := doJSON(t, client, http.MethodGet, url, f.me, nil)
			require.Equal(t, http.StatusOK, status)
			require.Len(t, body["comments"], 1)
		})

		t.Run("hide strangers", func(t *testing.T) {
			// Both my sibling and my new spouse see my profile, but not each other's.
			stranger := f.login(t, "stranger")
			f.relate(t, f.me, stranger, "spouse")
			mine := f.url("/comment/%d", f.me)
			for _, id := range []int{f.sibling, f.me} {
				status, _ := doJSON(t, client, http.MethodPost, mine, id, []byte(`{"message": "Hi"}`))
				require.Equal(t, http.StatusOK, status)
			}

			status, body := doJSON(t, client, http.MethodGet, mine, stranger, nil)
			require.Equal(t, http.StatusOK, status)
			comments := body["comments"].([]any)
			require.Len(t, comments, 2)
			commenters := []any{comments[0].(map[string]any)["commenter"], comments[1].(map[string]any)["commenter"]}
			require.Contains(t, commenters, map[string]any{"hidden": true}, "my sibling is a stranger to them")
			require.NotEqual(t, comments[0].(map[string]any)["id"], comments[1].(map[string]any)["id"])
		})
	}
}
