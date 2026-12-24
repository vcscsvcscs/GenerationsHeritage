MATCH (t:ConditionTerm {id: $id})
CREATE (:ConditionName {key: $key, text: $name, language: $language})-[:Names]->(t)
RETURN t.id AS id;
