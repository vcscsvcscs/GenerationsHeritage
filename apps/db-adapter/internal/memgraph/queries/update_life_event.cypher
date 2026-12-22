MATCH (e:LifeEvent {id: $id})
WHERE e.version = $version
SET e += $changes
SET e += {version: $version + 1, updated_by_id: $userId, updated_at: $now}
RETURN e.id AS id;
