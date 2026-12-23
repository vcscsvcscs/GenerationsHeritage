MATCH (n:Person)
WHERE id(n) = $id
OPTIONAL MATCH (n)-[:Parent *BFS]->(x:Person)
WITH n, collect(DISTINCT x) AS ancestors
OPTIONAL MATCH (n)-[:Child *BFS]->(x:Person)
WITH n, ancestors, collect(DISTINCT x) AS descendants
OPTIONAL MATCH (n)-[:Sibling|Spouse]->(x:Person)
WITH n, ancestors, descendants, collect(DISTINCT x) AS close
OPTIONAL MATCH (n)-[:Parent *BFS]->(a:Person)-[:Child *BFS 1..4]->(x:Person)
WITH n, ancestors, descendants, close, collect(DISTINCT x) AS relatives
OPTIONAL MATCH (a:Person)-[:Sibling|Spouse]->(x:Person)
WHERE a IN ancestors
WITH n, ancestors, descendants, close, relatives, collect(DISTINCT x) AS besideAncestors
OPTIONAL MATCH (r:Person)-[:Spouse]->(x:Person)
WHERE r IN relatives
WITH n, ancestors, descendants, close, relatives, besideAncestors, collect(DISTINCT x) AS relativeSpouses
WITH n, toSet([n] + ancestors + descendants + close + relatives + besideAncestors + relativeSpouses) AS people
