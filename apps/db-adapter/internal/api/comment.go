package api

import (
	"context"

	"github.com/gin-gonic/gin"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/internal/memgraph"
	"github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/pkg/api"
)

type commentChange func(
	ctx context.Context, target memgraph.CommentTarget, userId int, message string,
) neo4j.ManagedTransactionWork

func (srv *server) getComments(c *gin.Context, target memgraph.CommentTarget, userId int) {
	srv.read(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.GetComments(ctx, target, userId)
	})
}

func (srv *server) changeComment(c *gin.Context, target memgraph.CommentTarget, userId int, change commentChange) {
	var body api.CommentInput
	if err := c.ShouldBindJSON(&body); err != nil {
		badRequest(c, err)

		return
	}

	message, err := validateComment(body.Message)
	if err != nil {
		badRequest(c, err)

		return
	}

	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return change(ctx, target, userId, message)
	})
}

func (srv *server) deleteComment(c *gin.Context, target memgraph.CommentTarget, userId int) {
	srv.write(c, func(ctx context.Context) neo4j.ManagedTransactionWork {
		return memgraph.DeleteComment(ctx, target, userId)
	})
}

func (srv *server) CommentOnPerson(c *gin.Context, id int, params api.CommentOnPersonParams) {
	srv.changeComment(c, memgraph.ProfileComments(id), params.XUserID, memgraph.WriteComment)
}

func (srv *server) EditCommentOnPerson(c *gin.Context, id int, params api.EditCommentOnPersonParams) {
	srv.changeComment(c, memgraph.ProfileComments(id), params.XUserID, memgraph.EditComment)
}

func (srv *server) DeleteCommentOnPerson(c *gin.Context, id int, params api.DeleteCommentOnPersonParams) {
	srv.deleteComment(c, memgraph.ProfileComments(id), params.XUserID)
}

func (srv *server) GetCommentsOnPerson(c *gin.Context, id int, params api.GetCommentsOnPersonParams) {
	srv.getComments(c, memgraph.ProfileComments(id), params.XUserID)
}

func (srv *server) CommentOnLifeEvent(c *gin.Context, id string, params api.CommentOnLifeEventParams) {
	srv.changeComment(c, memgraph.LifeEventComments(id), params.XUserID, memgraph.WriteComment)
}

func (srv *server) EditCommentOnLifeEvent(c *gin.Context, id string, params api.EditCommentOnLifeEventParams) {
	srv.changeComment(c, memgraph.LifeEventComments(id), params.XUserID, memgraph.EditComment)
}

func (srv *server) DeleteCommentOnLifeEvent(c *gin.Context, id string, params api.DeleteCommentOnLifeEventParams) {
	srv.deleteComment(c, memgraph.LifeEventComments(id), params.XUserID)
}

func (srv *server) GetCommentsOnLifeEvent(c *gin.Context, id string, params api.GetCommentsOnLifeEventParams) {
	srv.getComments(c, memgraph.LifeEventComments(id), params.XUserID)
}
