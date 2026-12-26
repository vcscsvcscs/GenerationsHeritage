MATCH (p:Person)-[:HasHealthRecord]->(r:HealthRecord {id: $id})
RETURN id(p) AS person, r.visibility AS visibility;
