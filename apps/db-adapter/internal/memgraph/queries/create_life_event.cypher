MATCH (p:Person)
WHERE id(p) = $personId
CREATE (p)-[:Experienced {key: $key, status: "accepted", invited_by: $userId, invited_at: $now, responded_at: $now}]->(e:LifeEvent)
SET e = $props
SET e += {id: $id, version: 1, participants_rev: 0, created_by_id: $userId, created_at: $now,
  updated_by_id: $userId, updated_at: $now}
RETURN e.id AS id;
