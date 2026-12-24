MATCH (n:ConditionName)-[:Names]->(t:ConditionTerm)
WHERE $category = "" OR t.category = $category
WITH t, substring(n.key, size(t.category) + 1) AS name
WHERE name CONTAINS $q
WITH t, min(CASE WHEN name = $q THEN 0 WHEN name STARTS WITH $q THEN 1 ELSE 2 END) AS match_rank, min(name) AS first_name
WITH t.id AS id, match_rank, first_name
ORDER BY match_rank, first_name, id
LIMIT 20
RETURN collect(id) AS ids;
