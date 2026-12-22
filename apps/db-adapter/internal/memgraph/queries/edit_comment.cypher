MATCH (p:Person)-[c:%[3]s]->%[1]s
WHERE id(p) = $userId AND %[2]s
SET c.message = $message, c.edited = $now
RETURN DISTINCT id(p) AS commenter;
