package memgraph

import _ "embed"

//go:embed queries/create_indexes.cypher
var CreateIndexesCypherQuery string

//go:embed queries/drop_indexes.cypher
var DropIndexesCypherQuery string

//go:embed queries/create_constraints.cypher
var CreateConstraintsCypherQuery string

//go:embed queries/drop_constraints.cypher
var DropConstraintsCypherQuery string

// Requires Person parameter.
// Returns p as person
//
//go:embed queries/create_person.cypher
var CreatePersonCypherQuery string

// Requires id parameter.
// Returns n as person
//
//go:embed queries/get_person_by_id.cypher
var GetPersonCypherQuery string

// Requires id, props parameter.
// Returns n as person
//
//go:embed queries/update_person.cypher
var UpdatePersonCypherQuery string

// Requires invite_code, props parameter.
//
//go:embed queries/update_person_by_invite_code.cypher
var UpdatePersonByInviteCodeCypherQuery string

// Requires google_id parameter.
// Returns n as person
//
//go:embed queries/get_person_by_google_id.cypher
var GetPersonByGoogleIdCypherQuery string

// Requires id parameter.
//
// Returns labels(n) AS labels, n AS person
//
//go:embed queries/soft_delete_person_by_id.cypher
var SoftDeletePersonCypherQuery string

// Requires id parameter.
//
//go:embed queries/hard_delete_person_by_id.cypher
var HardDeletePersonCypherQuery string

// Requires id1, id2 parameters.
//
// returns relationship
//
//go:embed queries/get_relationship.cypher
var GetRelationshipCypherQuery string

// Requires childId, parentId, childRelationship, parentRelationship parameters.
//
// returns relationships
//
//go:embed queries/create_child_parent_relationships.cypher
var CreateChildParentRelationshipCypherQuery string

// Requires childId, parentId parameters.
//
// returns relationships
//
//go:embed queries/create_sibling_relationships_based_on_parent.cypher
var CreateSiblingRelationshipsBasedOnParentCypherQuery string

// Requires id1, id2, Relationship1, Relationship1 parameters.
//
// return relationships
//
//go:embed queries/create_sibling_relationship.cypher
var CreateSiblingRelationshipCypherQuery string

// Requires id1, id2, Relationship1, Relationship1 parameters.
//
// return relationships
//
//go:embed queries/create_spouse_relationship.cypher
var CreateSpouseRelationshipCypherQuery string

// Requires id1, id2 parameters.
//
//go:embed queries/delete_relationship.cypher
var DeleteRelationshipCypherQuery string

// Requires id1, id2, relationship parameter.
//
// return relationship
//
//go:embed queries/update_relationship.cypher
var UpdateRelationshipCypherQuery string

// Requires id1, id2 parameter.
//
// return relationship
//
//go:embed queries/create_admin_relationship.cypher
var CreateAdminRelationshipCypherQuery string

// Requires id1, id2 parameter.
//
//go:embed queries/delete_admin_relationship.cypher
var DeleteAdminRelationshipCypherQuery string

// Requires id1, id2 parameter.
//
// return relationship
//
//go:embed queries/get_admin_relationship.cypher
var GetAdminRelationshipCypherQuery string

// Requires id parameter.
//
// returns admins
//
//go:embed queries/get_profile_admins.cypher
var GetProfileAdminsCypherQuery string

// Requires id parameter.
//
// returns managed
//
//go:embed queries/get_managed_profiles.cypher
var GetManagedProfilesCypherQuery string

// Requires id parameter.
//
// returns people, relationships
//
//go:embed queries/get_blood_relations_by_id.cypher
var GetBloodRelativesCypherQuery string

// Requires id parameter.
//
// returns people, relationships
//
//go:embed queries/get_family_tree_with_spouses.cypher
var GetFamilyTreeWithSpousesCypherQuery string

// Requires comment, id1 as commenter and id2 as profile that is commented on parameter.
//
// returns people, comments
//
//go:embed queries/comment.cypher
var CommentCypherQuery string

// Requires id1 as commenter and id2 as profile that is commented on parameter.
//
//go:embed queries/delete_comment.cypher
var DeleteCommentCypherQuery string

// Requires id1 as profile that is commented on parameter.
//
// returns comments, people
//
//go:embed queries/comments_on_profile.cypher
var CommentsOnProfileCypherQuery string

// Requires id as the creator person and Recipe parameters.
//
// Creates (:Person)-[:Created]->(:Recipe), returns r as recipe
//
//go:embed queries/create_recipe.cypher
var CreateRecipeCypherQuery string

// Requires id and includeDeleted parameters.
//
// returns r as recipe and the creator person id as creator_id (null if there is none)
//
//go:embed queries/get_recipe_by_id.cypher
var GetRecipeByIdCypherQuery string

// Requires id of the person parameter.
//
// returns recipeRelations (Likes and Created relationships) and recipes
//
//go:embed queries/get_recipes_by_person_id.cypher
var GetRecipesByPersonIdCypherQuery string

// Requires id, props parameters.
//
// returns r as recipe
//
//go:embed queries/update_recipe.cypher
var UpdateRecipeCypherQuery string

// Requires id parameter.
//
// returns labels(r) AS labels, r AS recipe
//
//go:embed queries/soft_delete_recipe_by_id.cypher
var SoftDeleteRecipeCypherQuery string

// Requires id parameter.
//
//go:embed queries/hard_delete_recipe_by_id.cypher
var HardDeleteRecipeCypherQuery string

// Requires id1 as person, id2 as recipe and relationship parameters.
//
// returns l as relationship
//
//go:embed queries/create_recipe_likes.cypher
var CreateRecipeLikesCypherQuery string

// Requires id1 as person and id2 as recipe parameters.
//
//go:embed queries/delete_recipe_likes.cypher
var DeleteRecipeLikesCypherQuery string
