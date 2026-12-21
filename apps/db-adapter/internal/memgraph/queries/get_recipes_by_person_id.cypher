MATCH (p:Person)
WHERE id(p) = $id
OPTIONAL MATCH (p)-[rel:Likes|:Created]->(r:Recipe)
RETURN collect(rel) AS recipeRelations, collect(DISTINCT r) AS recipes