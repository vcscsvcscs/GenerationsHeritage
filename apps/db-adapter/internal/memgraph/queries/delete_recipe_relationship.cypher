MATCH (p:Person)-[l:Likes]->(r:Recipe)
WHERE id(p) = $personId AND id(r) = $recipeId
DELETE l
// A recipe without an author that nobody likes anymore could not be reached by anyone.
WITH DISTINCT r
OPTIONAL MATCH (r)<-[other:Created|Likes]-()
WITH r, count(other) AS others
WHERE others = 0
WITH r, id(r) AS deleted
DETACH DELETE r
CREATE (:DeletedId)
RETURN deleted;
