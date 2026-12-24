MATCH (:ConditionName {key: $key})-[:Names]->(t:ConditionTerm)
RETURN t.id AS id;
