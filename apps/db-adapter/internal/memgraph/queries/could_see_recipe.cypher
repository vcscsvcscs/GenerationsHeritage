MATCH (viewer:Person)
WHERE id(viewer) = $userId
MATCH (viewer)-[:Likes|Created]->(r:Recipe)
WHERE id(r) = $recipeId
RETURN r
UNION
MATCH (viewer:Person)-[:Admin]->(:Person)-[:Likes|Created]->(r:Recipe)
WHERE id(viewer) = $userId AND id(r) = $recipeId
RETURN r
UNION
MATCH (viewer:Person)-[:Parent|Child|Sibling|Spouse *BFS ..%d]-(relative:Person)-[:Likes|Created]->(r:Recipe)
WHERE id(viewer) = $userId AND id(r) = $recipeId
RETURN r
