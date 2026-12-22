MATCH (p:Person), %s
WHERE id(p) = $userId AND %s
SET p.first_name = p.first_name
WITH p, target
MERGE (p)-[c:%s]->(target)
ON CREATE SET c.key = $key
SET c.message = $message, c.sent_at = $now, c.edited = null
RETURN DISTINCT id(p) AS commenter;
