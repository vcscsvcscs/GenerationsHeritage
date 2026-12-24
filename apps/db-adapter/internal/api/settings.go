package api

import (
	"context"
	"errors"
	"fmt"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

const maxSettingLength = 32

// validateSettings checks what the generated types cannot express.
func validateSettings(changes *api.UserSettingsChanges) error {
	if changes.Language != nil {
		switch *changes.Language {
		case api.UserSettingsChangesLanguageEn, api.UserSettingsChangesLanguageHu:
		default:
			return fmt.Errorf("unknown language %q", *changes.Language)
		}
	}

	if changes.HealthReview != nil && *changes.HealthReview {
		return errors.New("the health review can only be cleared")
	}

	for _, value := range []*string{changes.Theme, changes.NoticeVersion} {
		if value != nil && (*value == "" || utf8.RuneCountInString(*value) > maxSettingLength) {
			return errors.New("the theme and notice version must have 1 to 32 characters")
		}
	}

	return nil
}

func (srv *server) GetSettings(c *gin.Context, params api.GetSettingsParams) {
	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.GetSettings(ctx, params.XUserID)
	})
}

func (srv *server) UpdateSettings(c *gin.Context, params api.UpdateSettingsParams) {
	var body api.UserSettingsChanges
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	if err := validateSettings(&body); err != nil {
		badRequest(c, err)

		return
	}

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.UpdateSettings(ctx, params.XUserID, &body)
	})
}
