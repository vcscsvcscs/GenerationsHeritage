MATCH (e:LifeEvent)
WHERE e.id IN $ids
OPTIONAL MATCH (:Person)-[c:CommentedOnEvent]->(e)
WITH e, count(c) AS comments
OPTIONAL MATCH (p:Person)-[r:Experienced]->(e)
WITH e, comments, p, r
ORDER BY r.invited_at, id(p)
WITH e, comments, collect(CASE WHEN p IS NOT NULL THEN {
  id: id(p),
  first_name: p.first_name,
  last_name: p.last_name,
  profile_picture: p.profile_picture,
  has_login: coalesce(p.google_id, "") <> "",
  key: r.key,
  status: r.status,
  invited_by: r.invited_by
} END) AS participants
OPTIONAL MATCH (u:Person)
WHERE id(u) = e.updated_by_id
RETURN properties(e) AS event, comments, participants,
CASE WHEN u IS NOT NULL THEN {
  id: id(u), first_name: u.first_name, last_name: u.last_name, profile_picture: u.profile_picture
} END AS updated_by
ORDER BY event.from, event.id;
