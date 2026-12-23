MATCH (p:Person)-[r:RelationshipRequest]-(:Person)
WHERE id(p) IN $personIds
WITH DISTINCT r
WITH r, startNode(r) AS a, endNode(r) AS b
ORDER BY r.requested_at, r.id
RETURN collect({
  request: properties(r),
  person1: {id: id(a), first_name: a.first_name, last_name: a.last_name, profile_picture: a.profile_picture},
  person2: {id: id(b), first_name: b.first_name, last_name: b.last_name, profile_picture: b.profile_picture}
}) AS requests;
