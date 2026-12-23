MATCH (p:Person)-[r:Experienced]->(e:LifeEvent {id: $id})
WHERE id(p) = $personId
DELETE r
RETURN true AS removed;
