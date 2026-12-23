MATCH (:Person)-[r:RelationshipRequest {id: $id}]->(p:Person)
WHERE id(p) = $id2
SET r += $changes
RETURN r.id AS id;
