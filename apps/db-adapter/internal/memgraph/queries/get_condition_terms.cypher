UNWIND toSet($ids) AS termId
MATCH (t:ConditionTerm {id: termId})
MATCH (n:ConditionName)-[:Names]->(t)
WITH t, n
ORDER BY id(n)
RETURN t.id AS id, t.category AS category, collect({name: n.text, language: n.language}) AS names;
