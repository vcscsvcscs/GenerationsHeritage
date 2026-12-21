MATCH (a:Person)-[r:Parent|Child|Sibling|Spouse]-(b:Person)
WHERE id(a) = $id1 AND id(b) = $id2
DELETE r;
