package memgraph

import (
	"context"
	"encoding/json"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/dbtype"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const (
	propHealthConsentAt = "health_consent_at"
	propHealthReview    = "health_review"
)

// GetSettings returns the *api.UserSettings of the user, empty if nothing was saved yet.
func GetSettings(ctx context.Context, userId int) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		return readSettings(ctx, tx, GetSettingsCypherQuery, map[string]any{"userId": userId})
	}
}

// UpdateSettings changes only what is set in changes and returns the *api.UserSettings.
// Withdrawing the health consent deletes the user's own health records.
func UpdateSettings(ctx context.Context, userId int, changes *api.UserSettingsChanges) neo4j.ManagedTransactionWork {
	return func(tx neo4j.ManagedTransaction) (any, error) {
		props := StructToMap(changes)
		if changes.NoticeVersion != nil {
			props["notice_accepted_at"] = time.Now().Unix()
		}

		delete(props, "health_consent")
		if changes.HealthReview != nil {
			props[propHealthReview] = nil
		}

		withdrawn := changes.HealthConsent != nil && !*changes.HealthConsent
		switch {
		case withdrawn:
			props[propHealthConsentAt], props[propHealthReview] = nil, nil
		case changes.HealthConsent != nil:
			props[propHealthConsentAt] = time.Now().Unix()
		}

		settings, err := readSettings(ctx, tx, UpdateSettingsCypherQuery, map[string]any{paramUserID: userId, "props": props})
		if err != nil || !withdrawn {
			return settings, err
		}

		_, err = tx.Run(ctx, DeleteOwnHealthRecordsCypherQuery, map[string]any{paramUserID: userId})

		return settings, err
	}
}

func readSettings(
	ctx context.Context, tx neo4j.ManagedTransaction, query string, params map[string]any,
) (*api.UserSettings, error) {
	record, err := runSingle(ctx, tx, query, params)
	if err != nil {
		return nil, err
	}

	settings := &api.UserSettings{}
	raw, _ := record.Get("settings")
	node, ok := raw.(dbtype.Node)
	if !ok {
		return settings, nil
	}

	encoded, err := json.Marshal(node.Props)
	if err != nil {
		return nil, err
	}

	return settings, json.Unmarshal(encoded, settings)
}
