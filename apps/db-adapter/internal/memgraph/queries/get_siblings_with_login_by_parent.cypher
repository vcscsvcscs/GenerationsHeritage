MATCH (a:Person)-[:Parent]->(b:Person)-[:Child]->(c:Person)
WHERE id(a) = $childId AND id(b) = $parentId AND id(c) != id(a)
  AND coalesce(a.google_id, "") <> "" AND coalesce(c.google_id, "") <> ""
RETURN collect(DISTINCT id(c)) AS siblings;
