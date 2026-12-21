MATCH (p:Person)-[l:Likes]->(r:Recipe)
WHERE id(p) = $id1 AND id(r) = $id2
DELETE l;