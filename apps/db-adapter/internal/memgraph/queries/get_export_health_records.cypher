MATCH (p:Person)
WHERE id(p) = $userId
OPTIONAL MATCH (p)-[:HasHealthRecord]->(r:HealthRecord)-[:About]->(t:ConditionTerm)<-[:Names]-(n:ConditionName)
WITH r, t, n
ORDER BY r.updated_at, r.id, id(n)
WITH r, t.category AS category, collect(n.text) AS names
RETURN collect(CASE WHEN r IS NOT NULL THEN {properties: properties(r), category: category, names: names} END) AS entries;
