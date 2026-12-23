MATCH (n:Person), (t:Person)
WHERE id(n) = $userId AND id(t) = $targetId
OPTIONAL MATCH (n)-[:Parent *BFS]->(x:Person)
WITH n, t, collect(DISTINCT x) AS ancestors
OPTIONAL MATCH (a:Person)-[:Sibling]->(x:Person)
WHERE a = n OR a IN ancestors
WITH n, t, ancestors, collect(DISTINCT x) AS siblings
WITH n, t, [n] + ancestors + siblings AS roots
OPTIONAL MATCH (r:Person)-[:Child *BFS]->(x:Person)
WHERE r IN roots
WITH n, t, roots, collect(DISTINCT x) AS descendants
OPTIONAL MATCH (n)-[:Spouse]->(x:Person)
WITH t, roots + descendants AS blood, collect(x) AS spouses
WITH t, blood + spouses AS family
WHERE t IN family
RETURN id(t) AS id;
