package api

import (
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
	"golang.org/x/text/unicode/norm"
)

const (
	maxOnsetAge   = 130
	maxNoteLength = 2000
	minNameLength = 2
	maxNameLength = 80
	// It is this much later somewhere than in UTC, where the date is not in the future yet.
	maxTimeZone = 14 * time.Hour
)

func validateNewHealthRecord(record *api.HealthRecordInput) error {
	if record.TermId == "" {
		return errors.New("a term is required")
	}

	return validateHealthRecord(record.OnsetAge, record.Date, record.Note, &record.Certainty, record.Visibility)
}

// validateHealthRecord checks the fields that are set.
func validateHealthRecord(
	onsetAge *int, date, note *string, certainty *api.HealthCertainty, visibility *api.HealthVisibility,
) error {
	if onsetAge != nil && (*onsetAge < 0 || *onsetAge > maxOnsetAge) {
		return fmt.Errorf("the age must be between 0 and %d", maxOnsetAge)
	}

	// The value is left out of the message: it is health data.
	if date != nil && !isPartialDate(*date) {
		return errors.New("the date must be like 1950, 1950-05 or 1950-05-10")
	}

	if date != nil && *date > time.Now().UTC().Add(maxTimeZone).Format(time.DateOnly)[:len(*date)] {
		return errors.New("the date cannot be in the future")
	}

	if note != nil && utf8.RuneCountInString(*note) > maxNoteLength {
		return fmt.Errorf("the note can be at most %d characters", maxNoteLength)
	}

	if certainty != nil {
		switch *certainty {
		case api.Diagnosed, api.FamilySays:
		default:
			return errors.New("unknown certainty")
		}
	}

	if visibility != nil {
		switch *visibility {
		case api.Private, api.Close, api.Family:
		default:
			return errors.New("unknown visibility")
		}
	}

	return nil
}

func validateCategory(category api.ConditionCategory) error {
	switch category {
	case api.Condition, api.Cancer, api.Allergy, api.MentalHealth, api.Infection, api.Medication:
		return nil
	default:
		return errors.New("unknown category")
	}
}

// cleanName returns a condition name as it is stored.
func cleanName(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	// Format characters are invisible, and would allow two names that look the same.
	if strings.ContainsFunc(raw, func(r rune) bool { return unicode.IsControl(r) || unicode.Is(unicode.Cf, r) }) {
		return "", errors.New("a name cannot contain control characters")
	}

	// These are drawn as nothing, though some count as letters. Private use characters are drawn differently everywhere.
	if strings.ContainsFunc(norm.NFKD.String(raw), func(r rune) bool {
		return r == '\u115f' || r == '\u1160' || r == '\u2800' || unicode.Is(unicode.Co, r)
	}) {
		return "", errors.New("a name cannot contain invisible characters")
	}

	name := norm.NFC.String(strings.Join(strings.Fields(raw), " "))
	length := utf8.RuneCountInString(name)
	if length < minNameLength || length > maxNameLength {
		return "", fmt.Errorf("a name must have %d to %d characters", minNameLength, maxNameLength)
	}

	if !strings.ContainsFunc(memgraph.NormalizeName(name), func(r rune) bool {
		return unicode.IsLetter(r) || unicode.IsDigit(r)
	}) {
		return "", errors.New("a name must have a letter or a digit")
	}

	return name, nil
}

// validateName cleans the name in place.
func validateName(name *string, language api.ConditionNameLanguage) error {
	if language != api.EnglishName && language != api.HungarianName {
		return errors.New("unknown language")
	}

	cleaned, err := cleanName(*name)
	*name = cleaned

	return err
}
