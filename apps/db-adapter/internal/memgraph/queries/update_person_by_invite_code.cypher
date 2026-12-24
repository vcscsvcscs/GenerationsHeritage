MATCH (n:Person)
WHERE n.invite_code = $invite_code AND $invite_code <> "" AND coalesce(n.google_id, "") = ""
SET n += $props
WITH n
// Requests made before there was anyone to ask would be decided without the new owner.
OPTIONAL MATCH (n)-[request:RelationshipRequest]-(:Person)
WHERE NOT id(n) IN request.awaiting
DELETE request
WITH DISTINCT n
// What admins entered and shared is the new owner's to share again.
OPTIONAL MATCH (n)-[:HasHealthRecord]->(r:HealthRecord)
SET r.visibility = "private"
WITH n, count(r) AS records
FOREACH (claimed IN CASE WHEN records > 0 THEN [n] ELSE [] END |
  MERGE (claimed)-[:HasSettings]->(s:UserSettings)
  SET s.health_review = true)
RETURN n AS person