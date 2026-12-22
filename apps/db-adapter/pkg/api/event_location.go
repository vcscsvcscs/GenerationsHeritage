package api

import (
	"encoding/json"
	"errors"
)

// UnmarshalJSON rejects a location without both coordinates. They would silently become 0, a place in the Atlantic.
func (l *EventLocation) UnmarshalJSON(data []byte) error {
	type plain EventLocation
	var coordinates struct {
		Lat *float64 `json:"lat"`
		Lng *float64 `json:"lng"`
	}
	if err := json.Unmarshal(data, &coordinates); err != nil {
		return err
	}

	if coordinates.Lat == nil || coordinates.Lng == nil {
		return errors.New("a location needs both lat and lng")
	}

	return json.Unmarshal(data, (*plain)(l))
}
