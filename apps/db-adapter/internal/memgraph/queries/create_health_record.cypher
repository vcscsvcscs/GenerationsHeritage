MATCH (p:Person), (t:ConditionTerm {id: $termId})
WHERE id(p) = $personId
CREATE (p)-[:HasHealthRecord]->(r:HealthRecord)-[:About]->(t)
SET r = $props
RETURN r.id AS id;
