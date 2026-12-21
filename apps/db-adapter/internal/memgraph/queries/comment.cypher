MATCH (p:Person), %s
WHERE id(p) = $userId AND %s
MERGE (p)-[c:%s]->(target)
ON CREATE SET c.key = $key
SET c.message = $message, c.sent_at = $now, c.edited = null
RETURN id(p) AS commenter;
