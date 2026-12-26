MATCH (p:Person)
WHERE id(p) = $userId
OPTIONAL MATCH (p)-[:HasSettings]->(s:UserSettings)
RETURN properties(p) AS profile, properties(s) AS settings;
