CREATE (t:ConditionTerm {id: $id, category: $category})
CREATE (:ConditionName {key: $key, text: $name, language: $language})-[:Names]->(t)
RETURN t.id AS id;
