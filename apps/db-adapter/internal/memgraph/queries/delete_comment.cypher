MATCH (p:Person)-[c:%[3]s]->%[1]s
WHERE id(p) = $userId AND %[2]s
DELETE c
RETURN DISTINCT true AS deleted;
