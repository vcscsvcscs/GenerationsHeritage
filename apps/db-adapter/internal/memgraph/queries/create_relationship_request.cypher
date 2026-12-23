MATCH (a:Person), (b:Person)
WHERE id(a) = $id1 AND id(b) = $id2
CREATE (a)-[r:RelationshipRequest]->(b)
SET r = $request
RETURN r.id AS id;
