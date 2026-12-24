package api

import (
	"fmt"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
)

func TestErrorBody(t *testing.T) {
	consent := fmt.Errorf("wrapped: %w", memgraph.ErrConsentRequired)
	assert.Equal(t, gin.H{"msg": consent.Error(), "code": "consent_required"}, errorBody(consent))
	assert.NotContains(t, errorBody(memgraph.ErrForbidden), "code")
}
