MATCH (e:LifeEvent {id: $id})
WHERE e.version = $version
WITH e, {id: e.id, version: e.version + 1, participants_rev: e.participants_rev,
  created_by_id: e.created_by_id, created_at: e.created_at, updated_by_id: $userId, updated_at: $now} AS kept
SET e = $props
SET e += kept
RETURN e.id AS id;
