MATCH (r)
WHERE id(r) = $id AND (r:Recipe OR ($includeDeleted AND r:DeletedRecipe))
OPTIONAL MATCH (c:Person)-[:Created]->(r)
RETURN r AS recipe, CASE WHEN c IS NULL THEN null ELSE id(c) END AS creator_id