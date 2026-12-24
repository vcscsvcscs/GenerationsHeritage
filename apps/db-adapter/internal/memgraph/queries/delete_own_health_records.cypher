MATCH (p:Person)-[:HasHealthRecord]->(r:HealthRecord)
WHERE id(p) = $userId
DETACH DELETE r;
