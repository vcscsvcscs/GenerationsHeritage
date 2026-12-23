MATCH (p:Person)-[r:Experienced]->(e:LifeEvent {id: $id})
WHERE id(p) = $personId
SET r.status = $status, r.responded_at = $now
RETURN r.status AS status;
