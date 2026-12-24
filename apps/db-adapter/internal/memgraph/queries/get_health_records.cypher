MATCH (p:Person)-[:HasHealthRecord]->(r:HealthRecord)-[:About]->(t:ConditionTerm)
WHERE id(p) = $personId AND r.visibility IN $visibilities
RETURN properties(r) AS record, t.id AS term_id
ORDER BY r.updated_at DESC, r.id;
