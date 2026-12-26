package api

import (
	"context"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

func (srv *server) DeleteAccount(c *gin.Context, params api.DeleteAccountParams) {
	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.DeleteAccount(ctx, params.XUserID)
	})
}

func (srv *server) ExportAccount(c *gin.Context, params api.ExportAccountParams) {
	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.ExportAccount(ctx, params.XUserID)
	})
}
