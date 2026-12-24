MATCH (p:Person)-[:Created]->(recipe)
WHERE id(p) = $userId
OPTIONAL MATCH (recipe)-[v:VariationOf]->()
WITH recipe, v
ORDER BY id(recipe)
RETURN collect({properties: properties(recipe), variation_notes: v.notes}) AS entries;
