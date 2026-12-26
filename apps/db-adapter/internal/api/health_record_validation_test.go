package api

import (
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func TestValidateNewHealthRecord(t *testing.T) {
	record := func(change func(*api.HealthRecordInput)) *api.HealthRecordInput {
		r := &api.HealthRecordInput{TermId: "term", Certainty: api.Diagnosed}
		change(r)

		return r
	}

	valid := map[string]func(*api.HealthRecordInput){
		"least":        func(*api.HealthRecordInput) {},
		"youngest":     func(r *api.HealthRecordInput) { r.OnsetAge = ptr(0) },
		"oldest":       func(r *api.HealthRecordInput) { r.OnsetAge = ptr(maxOnsetAge) },
		"today":        func(r *api.HealthRecordInput) { r.Date = ptr(time.Now().Format(time.DateOnly)) },
		"year":         func(r *api.HealthRecordInput) { r.Date = ptr("1950") },
		"day":          func(r *api.HealthRecordInput) { r.Date = ptr("1950-05-10") },
		"longest note": func(r *api.HealthRecordInput) { r.Note = ptr(strings.Repeat("é", maxNoteLength)) },
		"shared":       func(r *api.HealthRecordInput) { r.Visibility = ptr(api.Family) },
	}
	for name, change := range valid {
		t.Run(name, func(t *testing.T) {
			require.NoError(t, validateNewHealthRecord(record(change)))
		})
	}

	invalid := map[string]func(*api.HealthRecordInput){
		"no term":            func(r *api.HealthRecordInput) { r.TermId = "" },
		"no certainty":       func(r *api.HealthRecordInput) { r.Certainty = "" },
		"negative age":       func(r *api.HealthRecordInput) { r.OnsetAge = ptr(-1) },
		"too old":            func(r *api.HealthRecordInput) { r.OnsetAge = ptr(maxOnsetAge + 1) },
		"future date":        func(r *api.HealthRecordInput) { r.Date = ptr("2999-01") },
		"bad date":           func(r *api.HealthRecordInput) { r.Date = ptr("1950-13") },
		"empty date":         func(r *api.HealthRecordInput) { r.Date = ptr("") },
		"long note":          func(r *api.HealthRecordInput) { r.Note = ptr(strings.Repeat("a", maxNoteLength+1)) },
		"unknown visibility": func(r *api.HealthRecordInput) { r.Visibility = ptr(api.HealthVisibility("public")) },
	}
	for name, change := range invalid {
		t.Run(name, func(t *testing.T) {
			require.Error(t, validateNewHealthRecord(record(change)))
		})
	}
}

func TestCleanName(t *testing.T) {
	valid := map[string]string{
		"Flu":                         "Flu",
		"Lung   cancer":               "Lung cancer",
		"Mellra\u0301k":               "Mellrák",
		strings.Repeat("é", 80):       strings.Repeat("é", 80),
		"  " + strings.Repeat("a", 2): "aa",
	}
	for raw, want := range valid {
		name, err := cleanName(raw)
		require.NoError(t, err, "%q", raw)
		require.Equal(t, want, name)
	}

	invalid := []string{"--", "''", "\u3164\u3164", "ab\u3164", "\u2800a", "a\u115fb", "a\u1160", "a\uffa0", "a\ue000b", "", " a ", strings.Repeat("a", 81), "two\nlines", "a\tb", "zero\u200bwidth", "\u0301\u0301"}
	for _, raw := range invalid {
		_, err := cleanName(raw)
		require.Error(t, err, "%q", raw)
	}
}
