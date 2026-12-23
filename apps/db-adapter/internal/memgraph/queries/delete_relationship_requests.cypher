MATCH (a:Person)-[r:RelationshipRequest]-(b:Person)
WHERE id(a) = $id1 AND id(b) = $id2
DELETE r;
