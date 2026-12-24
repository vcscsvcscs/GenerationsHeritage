MATCH (r:DeletedRecipe)
WHERE id(r) = $id
DETACH DELETE r
// So that the id is not handed out again, see hard_delete_person_by_id.cypher.
CREATE (:DeletedId);
