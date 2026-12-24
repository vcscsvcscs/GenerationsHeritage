MATCH ()-[r:RelationshipRequest]->()
WHERE r.requested_by = $userId
DELETE r;
