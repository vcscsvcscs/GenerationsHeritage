MATCH (p:Person)
WHERE id(p) IN $ids
RETURN collect({
  id: id(p), first_name: p.first_name, last_name: p.last_name, profile_picture: p.profile_picture,
  has_login: coalesce(p.google_id, "") <> ""
}) AS people;
