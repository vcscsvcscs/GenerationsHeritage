MATCH (p:Person)
WHERE id(p) = $id
CREATE (p)-[:Created {added: timestamp()}]->(r:Recipe $Recipe)
RETURN r AS recipe