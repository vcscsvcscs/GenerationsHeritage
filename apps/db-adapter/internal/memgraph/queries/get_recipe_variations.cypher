MATCH (viewer:Person)
WHERE id(viewer) = $userId
OPTIONAL MATCH (viewer)-[:Admin]->(managed:Person)
WITH viewer, collect(managed) AS managed
OPTIONAL MATCH (viewer)-[:Parent|Child|Sibling|Spouse *BFS ..%d]-(relative:Person)
WITH [viewer] + managed + collect(DISTINCT relative) AS visibleTo
MATCH (original:Recipe)<-[v:VariationOf]-(variation:Recipe)<-[:Created]-(creator:Person)
WHERE id(original) = $recipeId
MATCH (member:Person)-[:Likes|Created]->(variation)
WHERE member IN visibleTo
WITH DISTINCT variation, v, creator
RETURN variation, {
  notes: v.notes,
  created_at: v.created_at
} AS variation_relationship, {
  id: id(creator),
  first_name: creator.first_name,
  last_name: creator.last_name
} AS creator
ORDER BY variation_relationship.created_at DESC
