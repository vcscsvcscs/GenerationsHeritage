UNWIND $people AS wanted
MATCH (p:Person)
WHERE id(p) = wanted.id
MATCH (p)-[:HasHealthRecord]->(r:HealthRecord)-[:About]->(t:ConditionTerm)
WHERE r.visibility IN wanted.visibilities AND t.category IN $categories
WITH p, r, t
ORDER BY r.id
RETURN id(p) AS person, t.id AS term_id, r.onset_age AS onset_age, r.certainty AS certainty,
  r.cause_of_death AS cause_of_death;
