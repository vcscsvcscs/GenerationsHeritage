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
// returns deletedEvents and deletedRecipes (ids of what nobody else is connected to)
//
//go:embed queries/hard_delete_person_by_id.cypher
var HardDeletePersonCypherQuery string

// Requires id parameter. Writing to the node makes concurrent claims of the profile conflict and retry.
//
// returns has_login
//
//go:embed queries/lock_person_login.cypher
var LockPersonLoginCypherQuery string

// Requires userId parameter.
//
//go:embed queries/delete_requests_by_requester.cypher
var DeleteRequestsByRequesterCypherQuery string

// Requires userId parameter.
//
// returns profile, settings (null before anything was saved)
//
//go:embed queries/get_export_profile.cypher
var GetExportProfileCypherQuery string

// The other export queries require a userId parameter and return entries.
// They are separate, as collected lists with nulls in them do not group together.
var (
	//go:embed queries/get_export_relationships.cypher
	GetExportRelationshipsCypherQuery string
	//go:embed queries/get_export_comments.cypher
	GetExportCommentsCypherQuery string
	//go:embed queries/get_export_recipes.cypher
	GetExportRecipesCypherQuery string
	//go:embed queries/get_export_likes.cypher
	GetExportLikesCypherQuery string
	//go:embed queries/get_export_requests.cypher
	GetExportRequestsCypherQuery string
)

// Requires userId, recipeIds parameters. The same rule as could_see_recipe.cypher, for many recipes at once.
//
// returns ids
//
//go:embed queries/get_visible_recipes.cypher
var GetVisibleRecipesCypherQueryTemplate string

// Requires userId parameter.
//
// returns settings (null before anything was saved)
//
//go:embed queries/get_settings.cypher
var GetSettingsCypherQuery string

// Requires userId, props parameters. Writing to the person first makes concurrent saves conflict and retry,
// so there is only ever one settings node.
//
// returns settings
//
//go:embed queries/update_settings.cypher
var UpdateSettingsCypherQuery string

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

// Requires childId, parentId, agreed (ids) parameters. These are the siblings not linked without asking.
//
// returns siblings (id, awaiting: who of the two has a login and did not agree), child_has_login (same for each)
//
//go:embed queries/get_siblings_with_login_by_parent.cypher
var GetSiblingsWithLoginByParentCypherQuery string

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

// Requires id1, id2, lineage parameters.
//
// returns links (how many parent and child relationships were changed)
//
//go:embed queries/set_relationship_lineage.cypher
var SetRelationshipLineageCypherQuery string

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

// Requires userId, targetId parameters. Close family is every blood relative and the spouse of userId.
//
// returns id, or no record if targetId is not close family
//
//go:embed queries/get_close_family_member.cypher
var GetCloseFamilyMemberCypherQuery string

// Requires id parameter.
//
// returns people, relationships
//
//go:embed queries/get_blood_relations_by_id.cypher
var GetBloodRelativesCypherQuery string

// Collects everyone $id may see, themselves included. It is the start of a query: continue after it with n and people.
//
//go:embed queries/visible_people.cypher
var visiblePeopleCypherFragment string

//go:embed queries/get_family_tree_with_spouses.cypher
var familyTreeWithSpousesCypherFragment string

// Requires id parameter.
//
// returns people, relationships (every family relationship between the returned people)
var GetFamilyTreeWithSpousesCypherQuery = visiblePeopleCypherFragment + familyTreeWithSpousesCypherFragment

//go:embed queries/get_viewer.cypher
var viewerCypherFragment string

// Requires id parameter.
//
// returns visible (person ids), managed (id, has_login)
var GetViewerCypherQuery = visiblePeopleCypherFragment + viewerCypherFragment

// Requires userId, targetId, key, message, now parameters. See commentQuery for the placeholders.
//
// returns commenter
//
//go:embed queries/comment.cypher
var commentCypherTemplate string

// Requires userId, targetId, message, now parameters. See commentQuery for the placeholders.
//
// returns commenter
//
//go:embed queries/edit_comment.cypher
var editCommentCypherTemplate string

// Requires targetId parameter. See commentQuery for the placeholders.
//
// returns comments
//
//go:embed queries/get_comments.cypher
var getCommentsCypherTemplate string

// Requires userId, targetId parameters. See commentQuery for the placeholders.
//
// returns deleted
//
//go:embed queries/delete_comment.cypher
var deleteCommentCypherTemplate string

// Requires id1, id2 parameters. Writing to the people first makes concurrent changes between them conflict and retry.
//
// returns related (whether they are family already)
//
//go:embed queries/lock_people.cypher
var LockPeopleCypherQuery string

// Requires id1, id2, request parameters.
//
// returns id
//
//go:embed queries/create_relationship_request.cypher
var CreateRelationshipRequestCypherQuery string

// Requires personIds parameter.
//
// returns requests (request, person1, person2)
//
//go:embed queries/get_relationship_requests.cypher
var GetRelationshipRequestsCypherQuery string

// Requires id, id2, changes parameters.
//
// returns id
//
//go:embed queries/update_relationship_request.cypher
var UpdateRelationshipRequestCypherQuery string

// Requires id1, id2 parameters. Deletes all requests between the two.
//
//go:embed queries/delete_relationship_requests.cypher
var DeleteRelationshipRequestsCypherQuery string

//go:embed queries/create_life_event_constraint.cypher
var CreateLifeEventConstraintCypherQuery string

//go:embed queries/create_life_event_index.cypher
var CreateLifeEventIndexCypherQuery string

// Requires personId, userId, id, key, props, now parameters.
//
// returns id
//
//go:embed queries/create_life_event.cypher
var CreateLifeEventCypherQuery string

// Requires id, version, userId, props, now parameters. Matches nothing when version is outdated.
//
// returns id
//
//go:embed queries/update_life_event.cypher
var UpdateLifeEventCypherQuery string

// Requires ids parameter.
//
// returns one record per event: event, comments, participants, updated_by
//
//go:embed queries/get_life_events.cypher
var GetLifeEventsCypherQuery string

// Requires personIds, status parameters.
//
// returns ids
//
//go:embed queries/get_life_event_ids_of_people.cypher
var GetLifeEventIdsOfPeopleCypherQuery string

// Requires ids parameter.
//
// returns people
//
//go:embed queries/get_people_by_ids.cypher
var GetPeopleByIdsCypherQuery string

// Requires id parameter. Writing to the event first makes concurrent participant changes conflict and retry.
//
// returns id
//
//go:embed queries/lock_life_event.cypher
var LockLifeEventCypherQuery string

// Requires id, personId, userId, key, status, now parameters.
//
// returns key
//
//go:embed queries/invite_to_life_event.cypher
var InviteToLifeEventCypherQuery string

// Requires id, personId, status, now parameters.
//
// returns status
//
//go:embed queries/set_life_event_status.cypher
var SetLifeEventStatusCypherQuery string

// Requires id, personId parameters.
//
// returns removed
//
//go:embed queries/remove_life_event_participant.cypher
var RemoveLifeEventParticipantCypherQuery string

// Requires id parameter.
//
//go:embed queries/delete_life_event.cypher
var DeleteLifeEventCypherQuery string

// Requires personId, Recipe, Relationship parameters.
//
// returns recipe, relationship
//
//go:embed queries/create_recipe_with_relationship.cypher
var CreateRecipeWithRelationshipCypherQuery string

// Requires id, userId parameters.
//
// returns entries (recipe, relationship, created, can_edit) of the recipes liked or created by id
//
//go:embed queries/get_recipes_by_person_id.cypher
var GetRecipesByPersonIdCypherQuery string

// Requires id, props parameters. The %s placeholder takes an optional REMOVE clause, see UpdateRecipeQuery.
//
// returns recipe
//
//go:embed queries/update_recipe.cypher
var UpdateRecipeCypherQueryTemplate string

// Requires id parameter.
//
// returns labels, recipe
//
//go:embed queries/soft_delete_recipe.cypher
var SoftDeleteRecipeCypherQuery string

// Requires id parameter.
//
// returns labels
//
//go:embed queries/get_recipe_labels.cypher
var GetRecipeLabelsCypherQuery string

// Requires recipeId, userId parameters.
//
// returns recipe, can_edit
//
//go:embed queries/get_recipe_by_id.cypher
var GetRecipeByIdCypherQuery string

// Requires id parameter.
//
//go:embed queries/hard_delete_recipe.cypher
var HardDeleteRecipeCypherQuery string

// Requires personId, recipeId, Relationship parameters.
//
// returns relationship
//
//go:embed queries/create_recipe_relationship.cypher
var CreateRecipeRelationshipCypherQuery string

// Requires personId, recipeId parameters.
//
//go:embed queries/delete_recipe_relationship.cypher
var DeleteRecipeRelationshipCypherQuery string

// Requires recipeId, userId parameters.
// Returns r (recipe) if user is allowed to manage it.
//
//go:embed queries/could_manage_recipe.cypher
var CouldManageRecipeCypherQuery string

// Requires id parameter. Distance is embedded via fmt.Sprintf.
//
// returns entries (recipe, added_by, relationship, can_edit)
//
//go:embed queries/get_family_cookbook.cypher
var GetFamilyCookbookCypherQueryTemplate string

// Requires recipeId, userId parameters. Distance is embedded via fmt.Sprintf.
// Returns r (recipe) if user is allowed to see it: the recipe is liked or created by the user,
// by a family member up to MaxCookbookDistance hops away, or by a person the user is admin of.
//
//go:embed queries/could_see_recipe.cypher
var CouldSeeRecipeCypherQueryTemplate string

// Requires originalRecipeId, creatorId, RecipeProperties, VariationProperties, LikesProperties parameters.
//
// returns recipe, variation_relationship (notes, created_at), likes_relationship
//
//go:embed queries/create_recipe_variation.cypher
var CreateRecipeVariationCypherQuery string

// Requires recipeId, userId parameters. Distance is embedded via fmt.Sprintf.
// Only variations userId could see (as per CouldSeeRecipe) are returned; creator holds just id, first_name, last_name.
//
// returns variation, variation_relationship (notes, created_at), creator
//
//go:embed queries/get_recipe_variations.cypher
var GetRecipeVariationsCypherQueryTemplate string

// Requires personId, recipeId, Comment parameters.
//
// returns comment (message, sent_at, edited), commenter
//
//go:embed queries/comment_on_recipe.cypher
var CommentOnRecipeCypherQuery string

// Requires recipeId parameter.
//
// returns comments (array with commenter info)
//
//go:embed queries/get_recipe_comments.cypher
var GetRecipeCommentsCypherQuery string

// Requires personId, recipeId, message, edited parameters.
//
// returns comment, commenter
//
//go:embed queries/update_recipe_comment.cypher
var UpdateRecipeCommentCypherQuery string

// Requires personId, recipeId parameters.
//
// returns deleted
//
//go:embed queries/delete_recipe_comment.cypher
var DeleteRecipeCommentCypherQuery string

// Constraints and indexes of health records and condition terms.
var (
	//go:embed queries/create_health_record_constraint.cypher
	createHealthRecordConstraintCypherQuery string
	//go:embed queries/create_health_record_index.cypher
	createHealthRecordIndexCypherQuery string
	//go:embed queries/create_health_record_event_index.cypher
	createHealthRecordEventIndexCypherQuery string
	//go:embed queries/create_condition_term_constraint.cypher
	createConditionTermConstraintCypherQuery string
	//go:embed queries/create_condition_term_index.cypher
	createConditionTermIndexCypherQuery string
	//go:embed queries/create_condition_name_constraint.cypher
	createConditionNameConstraintCypherQuery string
	//go:embed queries/create_condition_name_label_index.cypher
	createConditionNameLabelIndexCypherQuery string
	//go:embed queries/create_condition_name_index.cypher
	createConditionNameIndexCypherQuery string
)

// Requires id, category, key, name, language parameters.
//
// returns id
//
//go:embed queries/create_condition_term.cypher
var CreateConditionTermCypherQuery string

// Requires id, key, name, language parameters.
//
// returns id
//
//go:embed queries/add_condition_name.cypher
var AddConditionNameCypherQuery string

// Requires key parameter.
//
// returns id of the term having the name, or no record
//
//go:embed queries/find_condition_term.cypher
var FindConditionTermCypherQuery string

// Requires id parameter. Writing to the term first makes concurrent new names conflict and retry.
//
// returns category, names (how many)
//
//go:embed queries/lock_condition_term.cypher
var LockConditionTermCypherQuery string

// Requires ids parameter.
//
// returns one record per term: id, category, names
//
//go:embed queries/get_condition_terms.cypher
var GetConditionTermsCypherQuery string

// Requires q (normalized), category (may be empty) parameters.
//
// returns ids, best matches first
//
//go:embed queries/search_condition_terms.cypher
var SearchConditionTermsCypherQuery string

// Requires id parameter.
//
// returns person (id), visibility
//
//go:embed queries/find_health_record.cypher
var FindHealthRecordCypherQuery string

// Requires personId, visibilities parameters.
//
// returns one record per health record: record, term_id
//
//go:embed queries/get_health_records.cypher
var GetHealthRecordsCypherQuery string

// Requires personId parameter.
//
// returns records (how many)
//
//go:embed queries/count_health_records.cypher
var CountHealthRecordsCypherQuery string

// Requires personId, termId, props parameters.
//
// returns id
//
//go:embed queries/create_health_record.cypher
var CreateHealthRecordCypherQuery string

// Requires id, userId, changes, now parameters.
//
// returns id
//
//go:embed queries/update_health_record.cypher
var UpdateHealthRecordCypherQuery string

// Requires id, termId parameters.
//
// returns id
//
//go:embed queries/set_health_record_term.cypher
var SetHealthRecordTermCypherQuery string

// Requires id parameter.
//
//go:embed queries/delete_health_record.cypher
var DeleteHealthRecordCypherQuery string

// Requires userId parameter.
//
//go:embed queries/delete_own_health_records.cypher
var DeleteOwnHealthRecordsCypherQuery string

// Requires ids parameter (of life events).
//
//go:embed queries/unlink_health_records.cypher
var UnlinkHealthRecordsCypherQuery string

// Requires personId parameter.
//
// returns relationships (all between those connected to the person by family), people (those of them not deleted),
// sexes (id, sex of all of them)
//
//go:embed queries/get_family_network.cypher
var GetFamilyNetworkCypherQuery string

// Requires personId parameter.
//
// returns people
//
//go:embed queries/get_admins_with_login.cypher
var GetAdminsWithLoginCypherQuery string

// Requires userId parameter.
//
// returns entries (properties, category, names)
//
//go:embed queries/get_export_health_records.cypher
var GetExportHealthRecordsCypherQuery string

// Requires people (id, visibilities), categories parameters.
//
// returns person, term_id, onset_age, certainty, cause_of_death (one row per record)
//
//go:embed queries/get_family_health_records.cypher
var GetFamilyHealthRecordsCypherQuery string
