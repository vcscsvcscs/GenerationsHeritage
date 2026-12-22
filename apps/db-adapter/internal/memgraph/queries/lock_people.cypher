MATCH (a:Person), (b:Person)
WHERE id(a) = $id1 AND id(b) = $id2
SET a.first_name = a.first_name
SET b.first_name = b.first_name
WITH a, b
OPTIONAL MATCH (a)-[r:Parent|Child|Sibling|Spouse]-(b)
RETURN count(r) > 0 AS related;
