package integration_tests

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const (
	themeKey  = "theme"
	darkTheme = "dark"
	nobody    = 999999999
)

func (f *family) settings(t *testing.T, userId int) api.UserSettings {
	t.Helper()

	var settings api.UserSettings
	f.call(t, http.MethodGet, "/settings", userId, http.StatusOK, nil, &settings)

	return settings
}

func testSettings(t *testing.T, f *family) {
	require.Equal(t, api.UserSettings{}, f.settings(t, f.me))

	change := func(payload map[string]any) api.UserSettings {
		var settings api.UserSettings
		f.call(t, http.MethodPatch, "/settings", f.me, http.StatusOK, payload, &settings)

		return settings
	}

	saved := change(map[string]any{"language": english, themeKey: darkTheme})
	require.Equal(t, api.UserSettingsLanguageEn, *saved.Language)
	require.Nil(t, saved.NoticeAcceptedAt)

	saved = change(map[string]any{"notice_version": "2026-01-01", "notice_accepted_at": 1, "health_consent_at": 1})
	require.Equal(t, darkTheme, *saved.Theme, "what is not sent stays")
	require.Equal(t, "2026-01-01", *saved.NoticeVersion)
	require.Greater(t, *saved.NoticeAcceptedAt, 1, "the server sets the time")
	require.Nil(t, saved.HealthConsentAt, "only consenting sets it")
	require.Equal(t, saved, f.settings(t, f.me))

	for _, payload := range []map[string]any{{"language": "de"}, {themeKey: ""}} {
		f.call(t, http.MethodPatch, "/settings", f.me, http.StatusBadRequest, payload, nil)
	}

	// Settings are the user's own: neither relatives nor the profile carry them.
	require.Equal(t, api.UserSettings{}, f.settings(t, f.sibling))

	f.call(t, http.MethodGet, "/settings", nobody, http.StatusNotFound, nil, nil)
	f.call(t, http.MethodPatch, "/settings", nobody, http.StatusNotFound, map[string]any{themeKey: darkTheme}, nil)
}

// testConcurrentSettings fails if two first saves create two settings nodes: each would only hold one of the values.
func testConcurrentSettings(t *testing.T, f *family) {
	var results [6]int
	calls := make([]func(), len(results))
	for i := range calls {
		body := `{"theme": "dark"}`
		if i%2 == 0 {
			body = `{"language": "hu"}`
		}
		calls[i] = func() { results[i] = f.status(t, http.MethodPatch, "/settings", f.me, body) }
	}
	together(calls...)
	for _, status := range results {
		require.Equal(t, http.StatusOK, status)
	}

	settings := f.settings(t, f.me)
	require.NotNil(t, settings.Theme)
	require.NotNil(t, settings.Language)
}

// testDeletedSettings checks that a hard delete leaves no settings behind for a reused id to find.
func testDeletedSettings(t *testing.T, f *family) {
	f.call(t, http.MethodPatch, "/settings", f.outsider, http.StatusOK, map[string]any{themeKey: darkTheme}, nil)

	f.call(t, http.MethodDelete, fmt.Sprintf("/person/%d", f.outsider), f.outsider, http.StatusOK, nil, nil)
	f.call(t, http.MethodGet, "/settings", f.outsider, http.StatusNotFound, nil, nil)
	f.call(t, http.MethodDelete, fmt.Sprintf("/person/%d/hard-delete", f.outsider), f.outsider, http.StatusOK, nil, nil)
}
