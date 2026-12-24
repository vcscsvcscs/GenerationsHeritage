MATCH (viewer:Person)
WHERE id(viewer) = $userId
OPTIONAL MATCH (viewer)-[:Admin]->(managed:Person)
WITH viewer, collect(managed) AS managed
OPTIONAL MATCH (viewer)-[:Parent|Child|Sibling|Spouse *BFS ..%d]-(relative:Person)
WITH [viewer] + managed + collect(DISTINCT relative) AS visibleTo
OPTIONAL MATCH (member:Person)-[:Likes|Created]->(r:Recipe)
WHERE id(r) IN $recipeIds AND member IN visibleTo
RETURN collect(DISTINCT id(r)) AS ids;
