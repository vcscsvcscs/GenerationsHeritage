MATCH (n:Person), (t:Person)
WHERE id(n) = $userId AND id(t) = $targetId
OPTIONAL MATCH (n)-[:Parent *BFS]->(x:Person)
WITH n, t, [n] + collect(DISTINCT x) AS own
OPTIONAL MATCH (t)-[:Parent *BFS]->(x:Person)
WITH n, t, own, [t] + collect(DISTINCT x) AS theirs
OPTIONAL MATCH (a:Person)-[:Sibling]->(b:Person)
WHERE a IN own AND b IN theirs
WITH n, t, own, theirs, count(b) AS siblings
OPTIONAL MATCH (n)-[s:Spouse]->(t)
WITH t, own, theirs, siblings, count(s) AS spouses
WHERE siblings > 0 OR spouses > 0 OR any(x IN theirs WHERE x IN own)
RETURN id(t) AS id;
