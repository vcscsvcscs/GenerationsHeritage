MATCH (p:Person), (e:LifeEvent {id: $id})
WHERE id(p) = $personId
CREATE (p)-[r:Experienced {key: $key, status: $status, invited_by: $userId, invited_at: $now}]->(e)
RETURN r.key AS key;
