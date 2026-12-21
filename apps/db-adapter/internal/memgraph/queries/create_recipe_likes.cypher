MATCH (p:Person), (r:Recipe)
WHERE id(p) = $id1 AND id(r) = $id2
MERGE (p)-[l:Likes]->(r)
SET l += $relationship
RETURN l AS relationship