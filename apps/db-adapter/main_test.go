package main

import (
	"net/http"
	"os"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/testcontainers/testcontainers-go"
	"github.com/testcontainers/testcontainers-go/network"
	"github.com/testcontainers/testcontainers-go/wait"
	integration_tests "github.com/vcscsvcscs/GenerationsHeritage/apps/db-adapter/integration-tests"
)

func TestIntegration(t *testing.T) {
	t.Parallel()

	// Run against an adapter (with an empty database) that is already running, for machines without Docker.
	if uri := os.Getenv("INTEGRATION_DB_ADAPTER_URI"); uri != "" {
		IntegrationTestFlow(uri)(t)

		return
	}

	net, err := network.New(t.Context())
	require.NoError(t, err, "failed to create network")
	defer func() {
		if err := net.Remove(t.Context()); err != nil { //nolint:govet // ignore shadowing
			t.Logf("failed to remove network: %s", err)
		}
	}()

	DBreq := testcontainers.ContainerRequest{
		Name:         "memgraph",
		Hostname:     "memgraph",
		ExposedPorts: []string{"7687/tcp", "7444/tcp"},
		Image:        "memgraph/memgraph-mage:3.15.0",
		// ON_DISK_TRANSACTIONAL hides a vertex's edges after a property update (Memgraph bug); use in-memory.
		Cmd: []string{
			"--log-level=TRACE",
			"--storage-mode=IN_MEMORY_TRANSACTIONAL",
			"--storage-snapshot-interval-sec=86400",
			"--storage-snapshot-retention-count=60",
			"--storage-snapshot-on-exit=true",
		},
		Env: map[string]string{
			"MEMGRAPH_PASSWORD": "memgraph",
			"MEMGRAPH_USER":     "memgraph",
		},
		Networks:   []string{net.Name},
		WaitingFor: wait.ForListeningPort("7687/tcp"),
	}

	memgraphC, err := testcontainers.GenericContainer(t.Context(), testcontainers.GenericContainerRequest{
		ContainerRequest: DBreq,
		Started:          true,
	})
	defer testcontainers.CleanupContainer(t, memgraphC)
	if err != nil {
		t.Log(memgraphC.Logs(t.Context()))
	}
	require.NoError(t, err)

	memgraphHost, err := memgraphC.ContainerIP(t.Context())
	require.NoError(t, err)

	memgraphURI := "bolt://" + memgraphHost + ":7687" // + memgraphPort.Port()

	DBAdapterReq := testcontainers.ContainerRequest{
		FromDockerfile: testcontainers.FromDockerfile{
			Context:    "./",
			Dockerfile: "integration-test.dockerfile",
		},
		ExposedPorts: []string{"5237/tcp"},
		Env: map[string]string{
			"MEMGRAPH_URI": memgraphURI,
			"HTTP_PORT":    ":5237",
		},
		Networks:   []string{net.Name},
		WaitingFor: wait.ForListeningPort("5237/tcp"),
	}

	dbAdapterC, err := testcontainers.GenericContainer(t.Context(), testcontainers.GenericContainerRequest{
		ContainerRequest: DBAdapterReq,
		Started:          true,
	})
	defer testcontainers.CleanupContainer(t, dbAdapterC)
	if err != nil {
		aliasis, naerr := memgraphC.NetworkAliases(t.Context())
		if naerr != nil {
			t.Logf("failed to get network aliases: %s", naerr)
		} else {
			t.Log("Memgraph Network Aliases: ", aliasis)
		}
		t.Log("Memgraph Running: ", memgraphC.IsRunning())
		t.Log(dbAdapterC.Logs(t.Context()))
	}
	require.NoError(t, err)

	dbAdapterHost, err := dbAdapterC.Host(t.Context())
	require.NoError(t, err)
	dbAdapterPort, err := dbAdapterC.MappedPort(t.Context(), "5237/tcp")
	require.NoError(t, err)
	dbAdapterURI := "http://" + dbAdapterHost + ":" + dbAdapterPort.Port()

	IntegrationTestFlow(dbAdapterURI)(t)
}

func IntegrationTestFlow(dbAdapterURI string) func(t *testing.T) {
	return func(t *testing.T) {
		client := &http.Client{}
		t.Run("CreatePersonByGoogleIdAndGetById", integration_tests.TestPersonGoogle(dbAdapterURI))
		t.Run("CreatePerson", integration_tests.CreatePersonTest(dbAdapterURI, client))
		t.Run("UpdatePerson", integration_tests.UpdatePersonTest(dbAdapterURI, client))
		t.Run("ClearPersonProperties", integration_tests.ClearPersonPropertiesTest(dbAdapterURI, client))
		t.Run("AddInviteCodeToPerson", integration_tests.UpdatePersonWithInviteCodeTest(dbAdapterURI, client))
		t.Run("CreateFamilyTest", integration_tests.CreateAFamilyTest(dbAdapterURI, client))
		t.Run("CreateRelationships", integration_tests.CreateRelationshipsTest(dbAdapterURI, client))
		t.Run("GetRelationship", integration_tests.GetRelationshipTest(dbAdapterURI, client))
		t.Run("SoftDeletePerson", integration_tests.SoftDeletePersonTest(dbAdapterURI, client))
		t.Run("HardDeletePerson", integration_tests.HardDeletePersonTest(dbAdapterURI, client))
		t.Run("GetPersonById", integration_tests.GetPersonById(dbAdapterURI, client))
		t.Run("GetFamilyTreeByIdTest", integration_tests.GetFamilyTreeByIdTest(dbAdapterURI, client))
		t.Run("GetFamilyTreeWithSpousesByIdTest", integration_tests.GetFamilyTreeWithSpousesByIdTest(dbAdapterURI, client))
		t.Run("VerifyRelationships", integration_tests.UpdateRelationshipTest(dbAdapterURI, client))
		t.Run("DeleteRelationship", integration_tests.DeleteRelationshipTest(dbAdapterURI, client))
		t.Run("ProfileComments", integration_tests.ProfileCommentsTest(dbAdapterURI, client))
		t.Run("CreateRecipeForPerson", integration_tests.CreateRecipeForPersonTest(dbAdapterURI, client))
		t.Run("CreateRecipeForPersonForbidden", integration_tests.CreateRecipeForPersonForbiddenTest(dbAdapterURI, client))
		t.Run("GetRecipesByPersonId", integration_tests.GetRecipesByPersonIdTest(dbAdapterURI, client))
		t.Run("GetRecipe", integration_tests.GetRecipeTest(dbAdapterURI, client))
		t.Run("UpdateRecipe", integration_tests.UpdateRecipeTest(dbAdapterURI, client))
		t.Run("UpdateRecipeForbidden", integration_tests.UpdateRecipeForbiddenTest(dbAdapterURI, client))
		t.Run("CommentOnRecipe", integration_tests.CommentOnRecipeTest(dbAdapterURI, client))
		t.Run("GetRecipeComments", integration_tests.GetRecipeCommentsTest(dbAdapterURI, client))
		t.Run("UpdateRecipeComment", integration_tests.UpdateRecipeCommentTest(dbAdapterURI, client))
		t.Run("CommentOnRecipeUpsert", integration_tests.CommentOnRecipeUpsertTest(dbAdapterURI, client))
		t.Run("DeleteRecipeComment", integration_tests.DeleteRecipeCommentTest(dbAdapterURI, client))
		t.Run("MissingRecipeComment", integration_tests.MissingRecipeCommentTest(dbAdapterURI, client))
		t.Run("CreateRecipeVariation", integration_tests.CreateRecipeVariationTest(dbAdapterURI, client))
		t.Run("GetRecipeVariations", integration_tests.GetRecipeVariationsTest(dbAdapterURI, client))
		t.Run("GetRecipeVariationsForbidden", integration_tests.GetRecipeVariationsForbiddenTest(dbAdapterURI, client))
		t.Run("CreateRecipeRelationship", integration_tests.CreateRecipeRelationshipTest(dbAdapterURI, client))
		t.Run("CreateRecipeRelationshipForbidden", integration_tests.CreateRecipeRelationshipForbiddenTest(dbAdapterURI, client))
		t.Run("GetFamilyCookbook", integration_tests.GetFamilyCookbookTest(dbAdapterURI, client))
		t.Run("DeleteRecipeRelationshipForbidden", integration_tests.DeleteRecipeRelationshipForbiddenTest(dbAdapterURI, client))
		t.Run("CreatorUnlikingKeepsRecipe", integration_tests.CreatorUnlikingKeepsRecipeTest(dbAdapterURI, client))
		t.Run("DeleteRecipeRelationship", integration_tests.DeleteRecipeRelationshipTest(dbAdapterURI, client))
		t.Run("HardDeleteLiveRecipe", integration_tests.HardDeleteLiveRecipeTest(dbAdapterURI, client))
		t.Run("SoftDeleteRecipeForbidden", integration_tests.SoftDeleteRecipeForbiddenTest(dbAdapterURI, client))
		t.Run("SoftDeleteRecipe", integration_tests.SoftDeleteRecipeTest(dbAdapterURI, client))
		t.Run("SoftDeleteRecipeTwice", integration_tests.SoftDeleteRecipeTwiceTest(dbAdapterURI, client))
		t.Run("HardDeleteRecipe", integration_tests.HardDeleteRecipeTest(dbAdapterURI, client))
		t.Run("GetAdminRelationshipStatus", integration_tests.GetAdminRelationshipStatusTest(dbAdapterURI, client))
		t.Run("LifeEvents", integration_tests.LifeEventsTest(dbAdapterURI, client))
	}
}
