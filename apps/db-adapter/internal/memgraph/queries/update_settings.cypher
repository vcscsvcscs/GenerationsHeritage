MATCH (p:Person)
WHERE id(p) = $userId
SET p.first_name = p.first_name
WITH p
MERGE (p)-[:HasSettings]->(s:UserSettings)
SET s += $props
RETURN s AS settings;
