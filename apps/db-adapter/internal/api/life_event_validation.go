package api

import (
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const (
	maxTextLength                = 5000
	maxLocationDescriptionLength = 500
	maxStops                     = 50
	maxMedia                     = 100
	maxInvites                   = 50
	maxSearchedPeople            = 1000
	maxLatitude                  = 90
	maxLongitude                 = 180
)

// validateLifeEvent checks what the generated types cannot express. id is empty for an event that is not stored yet.
func validateLifeEvent(id string, event *api.LifeEventInput) error {
	for _, media := range []*[]api.Media{event.Photos, event.Videos, event.Audios} {
		if err := validateMedia(id, media); err != nil {
			return err
		}
	}

	if err := validateEventFields(
		event.From, event.To, event.Description, event.Type, event.Importance, event.Location,
	); err != nil {
		return err
	}

	if event.Stops == nil || len(*event.Stops) == 0 {
		return nil
	}

	if event.Type == nil || *event.Type != api.Travel {
		return errors.New("only travel events can have stops")
	}

	if len(*event.Stops) > maxStops {
		return fmt.Errorf("a travel event can have at most %d stops", maxStops)
	}

	for i := range *event.Stops {
		if err := validateStop(id, &(*event.Stops)[i]); err != nil {
			return fmt.Errorf("stop %d: %w", i+1, err)
		}
	}

	return nil
}

// validateMedia only accepts files that were uploaded for this event: everyone who sees it loads them.
func validateMedia(eventId string, media *[]api.Media) error {
	if media == nil || len(*media) == 0 {
		return nil
	}

	if eventId == "" {
		return errors.New("media can only be added to an existing event")
	}

	if len(*media) > maxMedia {
		return fmt.Errorf("an event can have at most %d files of a kind", maxMedia)
	}

	for i := range *media {
		item := &(*media)[i]
		if item.Url == nil || !strings.HasPrefix(*item.Url, "/api/media/events/"+eventId+"/") {
			return errors.New("the media does not belong to this event")
		}

		for _, text := range []*string{item.Name, item.Description} {
			if text != nil && utf8.RuneCountInString(*text) > maxTextLength {
				return fmt.Errorf("media texts can be at most %d characters", maxTextLength)
			}
		}
	}

	return nil
}

func validateStop(eventId string, stop *api.EventStop) error {
	if stop.Type != nil && *stop.Type == api.Travel {
		return errors.New("a stop cannot be a travel event")
	}

	if stop.Transport != nil {
		switch *stop.Transport {
		case api.Car, api.Plane, api.Submarine, api.Ship, api.Motorbike, api.Bus, api.Rv,
			api.Train, api.Bicycle, api.Walking, api.Horse:
		default:
			return fmt.Errorf("unknown transport %q", *stop.Transport)
		}
	}

	if err := validateMedia(eventId, stop.Photos); err != nil {
		return err
	}

	return validateEventFields(stop.From, stop.To, stop.Description, stop.Type, stop.Importance, stop.Location)
}

func validateEventFields(
	from, to, description *string,
	eventType *api.LifeEventType, importance *api.LifeEventImportance, location *api.EventLocation,
) error {
	if eventType != nil {
		switch *eventType {
		case api.WorkStudy, api.Holiday, api.Personal, api.Travel:
		default:
			return fmt.Errorf("unknown type %q", *eventType)
		}
	}

	if importance != nil {
		switch *importance {
		case api.VeryImportant, api.Important, api.Medium, api.Small:
		default:
			return fmt.Errorf("unknown importance %q", *importance)
		}
	}

	if description != nil && utf8.RuneCountInString(*description) > maxTextLength {
		return fmt.Errorf("the description can be at most %d characters", maxTextLength)
	}

	if err := validateLocation(location); err != nil {
		return err
	}

	return validatePeriod(from, to)
}

func validateLocation(location *api.EventLocation) error {
	if location == nil {
		return nil
	}

	if math.Abs(location.Lat) > maxLatitude || math.Abs(location.Lng) > maxLongitude {
		return errors.New("the coordinates are out of range")
	}

	if location.Description != nil && utf8.RuneCountInString(*location.Description) > maxLocationDescriptionLength {
		return fmt.Errorf("the location description can be at most %d characters", maxLocationDescriptionLength)
	}

	return nil
}

// validatePeriod accepts dates known to the year, month or day.
func validatePeriod(from, to *string) error {
	for _, date := range []*string{from, to} {
		if date != nil && !isPartialDate(*date) {
			return fmt.Errorf("%q is not a date like 1950, 1950-05 or 1950-05-10", *date)
		}
	}

	if from == nil || to == nil {
		return nil
	}

	// Compare only what both dates specify: 1950-05-10 until 1950 is fine.
	common := min(len(*from), len(*to))
	if (*from)[:common] > (*to)[:common] {
		return errors.New("the end is before the beginning")
	}

	return nil
}

func isPartialDate(date string) bool {
	for _, layout := range []string{time.DateOnly, "2006-01", "2006"} {
		if len(date) == len(layout) {
			_, err := time.Parse(layout, date)

			return err == nil
		}
	}

	return false
}

// validateComment returns the message without surrounding whitespace.
func validateComment(message string) (string, error) {
	message = strings.TrimSpace(message)
	if message == "" {
		return "", errors.New("the comment must not be empty")
	}

	if utf8.RuneCountInString(message) > maxTextLength {
		return "", fmt.Errorf("a comment can be at most %d characters", maxTextLength)
	}

	return message, nil
}
