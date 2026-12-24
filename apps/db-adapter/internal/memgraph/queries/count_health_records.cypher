MATCH (p:Person)
WHERE id(p) = $personId
OPTIONAL MATCH (p)-[:HasHealthRecord]->(r:HealthRecord)
RETURN count(r) AS records;
