MATCH (p:Person)-[c:%[3]s]->%[1]s
WHERE %[2]s
WITH p, c
ORDER BY id(p)
RETURN collect({
  key: coalesce(c.key, toString(id(c))), message: c.message, sent_at: c.sent_at, edited: c.edited,
  id: id(p), first_name: p.first_name, last_name: p.last_name, profile_picture: p.profile_picture
}) AS comments;
