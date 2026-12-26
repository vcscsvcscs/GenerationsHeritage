package memgraph

import (
	"context"
	"time"

	"github.com/neo4j/neo4j-go-driver/v5/neo4j"
	"github.com/neo4j/neo4j-go-driver/v5/neo4j/config"
	"go.uber.org/zap"
)

const (
	databaseReconnectTimeout  = 5 * time.Second
	databaseReconnectAttempts = 5
	// Without this the driver keeps retrying for 30 seconds, without pausing, after a request has timed out.
	databaseMaxRetryTime = 5 * time.Second
	schemaAttempts       = 30
	schemaRetryPause     = 2 * time.Second
)

func InitDatabase(logger *zap.Logger, dbURI, dbUser, dbPassword string) neo4j.DriverWithContext {
	driver, err := neo4j.NewDriverWithContext(dbURI, neo4j.BasicAuth(dbUser, dbPassword, ""), func(c *config.Config) {
		c.MaxTransactionRetryTime = databaseMaxRetryTime
	})
	if err != nil {
		logger.Panic("Unable to init driver due to:", zap.Error(err))
	}

	ctx := context.Background()
	for attempt := 1; attempt <= databaseReconnectAttempts; attempt++ {
		err = driver.VerifyConnectivity(ctx)
		if err == nil {
			break
		}

		logger.Warn("Retrying connection to db...",
			zap.Error(err),
			zap.String("dbUser", dbUser),
			zap.String("dbURI", dbURI),
			zap.Int("attempt", attempt),
		)
		time.Sleep(time.Duration(attempt) * databaseReconnectTimeout)
	}

	if err != nil {
		logger.Panic("Unable to connect to db after retries:", zap.Error(err),
			zap.String("dbUser", dbUser),
			zap.String("dbURI", dbURI),
		)
	}

	return driver
}

// EnsureSchema creates the unique constraints and indexes of life events, health records and condition terms.
// It is safe to repeat.
// Memgraph refuses while any other transaction is open, so it is tried again for a while.
func EnsureSchema(ctx context.Context, logger *zap.Logger, driver neo4j.DriverWithContext) error {
	var err error
	for attempt := 1; attempt <= schemaAttempts; attempt++ {
		if err = createSchema(ctx, driver); err == nil {
			return nil
		}

		logger.Warn("Could not create the schema", zap.Error(err), zap.Int("attempt", attempt))
		time.Sleep(schemaRetryPause)
	}

	return err
}

func createSchema(ctx context.Context, driver neo4j.DriverWithContext) error {
	session := driver.NewSession(ctx, neo4j.SessionConfig{})
	defer session.Close(ctx)

	// Schema statements cannot run inside a managed transaction.
	for _, query := range []string{
		CreateLifeEventConstraintCypherQuery, CreateLifeEventIndexCypherQuery,
		createHealthRecordConstraintCypherQuery, createHealthRecordIndexCypherQuery,
		createHealthRecordEventIndexCypherQuery,
		createConditionTermConstraintCypherQuery, createConditionTermIndexCypherQuery,
		createConditionNameConstraintCypherQuery, createConditionNameIndexCypherQuery,
		createConditionNameLabelIndexCypherQuery,
	} {
		result, err := session.Run(ctx, query, nil)
		if err != nil {
			return err
		}
		if _, err = result.Consume(ctx); err != nil {
			return err
		}
	}

	return nil
}
