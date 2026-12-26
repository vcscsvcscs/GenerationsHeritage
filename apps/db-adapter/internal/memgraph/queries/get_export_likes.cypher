MATCH (p:Person)-[l:Likes]->(recipe)
WHERE id(p) = $userId
WITH l, recipe
ORDER BY id(recipe)
RETURN collect({recipe_id: id(recipe), name: recipe.name, properties: properties(l)}) AS entries;
