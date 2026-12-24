package api

import (
	"errors"

	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func validateLineage(lineage *api.FamilyRelationshipLineage, parentChild bool) error {
	if lineage == nil {
		return nil
	}

	if !parentChild {
		return errors.New("only parent and child links have a lineage")
	}

	switch *lineage {
	case api.FamilyRelationshipLineageBiological, api.FamilyRelationshipLineageAdoptive,
		api.FamilyRelationshipLineageStep, api.FamilyRelationshipLineageUnknown:
		return nil
	default:
		return errors.New("invalid lineage")
	}
}
