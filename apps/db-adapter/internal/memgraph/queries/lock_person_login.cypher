MATCH (n)
WHERE id(n) = $id AND (n:Person OR n:DeletedPerson)
SET n.first_name = n.first_name
RETURN coalesce(n.google_id, "") <> "" AS has_login;
