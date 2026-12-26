MATCH (r:HealthRecord {id: $id})
DETACH DELETE r;
