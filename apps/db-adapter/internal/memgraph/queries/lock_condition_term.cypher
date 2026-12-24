MATCH (t:ConditionTerm {id: $id})
SET t.category = t.category
WITH t
MATCH (n)-[:Names]->(t)
RETURN t.category AS category, count(n) AS names;
