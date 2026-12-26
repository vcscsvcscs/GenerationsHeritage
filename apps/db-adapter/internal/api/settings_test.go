package api

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func TestValidateSettings(t *testing.T) {
	valid := map[string]api.UserSettingsChanges{
		"nothing": {},
		"all": {
			Language: ptr(api.UserSettingsChangesLanguageHu), Theme: ptr("dark"), NoticeVersion: ptr("2026-12-23"),
		},
		"longest": {Theme: ptr(strings.Repeat("é", maxSettingLength))},
	}
	for name, changes := range valid {
		t.Run(name, func(t *testing.T) {
			require.NoError(t, validateSettings(&changes))
		})
	}

	invalid := map[string]api.UserSettingsChanges{
		"unknown language":     {Language: ptr(api.UserSettingsChangesLanguage("de"))},
		"empty theme":          {Theme: ptr("")},
		"long theme":           {Theme: ptr(strings.Repeat("a", maxSettingLength+1))},
		"empty notice version": {NoticeVersion: ptr("")},
		"long notice version":  {NoticeVersion: ptr(strings.Repeat("1", maxSettingLength+1))},
		"asking for a review":  {HealthReview: ptr(true)},
	}
	for name, changes := range invalid {
		t.Run(name, func(t *testing.T) {
			require.Error(t, validateSettings(&changes))
		})
	}
}
