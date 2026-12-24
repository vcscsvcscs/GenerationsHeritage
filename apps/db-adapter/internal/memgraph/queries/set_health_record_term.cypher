MATCH (r:HealthRecord {id: $id})-[about:About]->(:ConditionTerm), (t:ConditionTerm {id: $termId})
DELETE about
CREATE (r)-[:About]->(t)
RETURN r.id AS id;
