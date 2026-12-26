MATCH (a:Person)-[:Parent]->(b:Person)-[:Child]->(c:Person)
WHERE id(a) = $childId AND id(b) = $parentId AND id(c) != id(a)
WITH DISTINCT a, c
WITH a, c, [x IN [a, c] WHERE coalesce(x.google_id, "") <> "" AND NOT id(x) IN $agreed | id(x)] AS awaiting
WHERE size(awaiting) > 0
RETURN collect({id: id(c), awaiting: awaiting}) AS siblings, collect(coalesce(a.google_id, "") <> "") AS child_has_login;
