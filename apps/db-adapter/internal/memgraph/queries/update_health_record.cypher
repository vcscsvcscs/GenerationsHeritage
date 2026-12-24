MATCH (r:HealthRecord {id: $id})
SET r += $changes
SET r += {version: r.version + 1, updated_by_id: $userId, updated_at: $now}
RETURN r.id AS id;
