MATCH (p:Person)
WHERE id(p) = $userId
OPTIONAL MATCH (p)-[:HasSettings]->(s:UserSettings)
RETURN s AS settings;
