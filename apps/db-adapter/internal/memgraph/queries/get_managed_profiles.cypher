MATCH (a)-[r1:Admin]->(b)
WHERE id(a) = $id
OPTIONAL MATCH (other:Person)-[:Admin]->(b)
WHERE id(other) <> $id AND coalesce(other.google_id, "") <> ""
WITH b, r1, count(other) AS others
RETURN
  collect(
    {
      id: id(b),
      label: labels(b),
      first_name: b.first_name,
      last_name: b.last_name,
      adminSince: r1.added,
      has_login: coalesce(b.google_id, "") <> "",
      has_other_admin: others > 0
    }
  ) AS managed;
