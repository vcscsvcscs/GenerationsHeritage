MATCH (a:Person)-[r:Parent|Child]-(b:Person)
WHERE id(a) = $id1 AND id(b) = $id2
SET r.lineage = $lineage
RETURN count(r) AS links;
