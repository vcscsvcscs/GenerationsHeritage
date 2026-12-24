MATCH (p:Person)
WHERE id(p) = $personId
OPTIONAL MATCH (p)-[:Parent|Child|Sibling|Spouse *BFS]-(other)
WITH p, collect(DISTINCT other) AS others
WITH toSet([p] + others) AS network
UNWIND network AS a
OPTIONAL MATCH (a)-[r:Parent|Child|Sibling|Spouse]->()
WITH network, collect(r) AS relationships
UNWIND network AS member
WITH relationships, member
WHERE "Person" IN labels(member)
RETURN relationships, collect({
  id: id(member), first_name: member.first_name, last_name: member.last_name,
  profile_picture: member.profile_picture, has_login: coalesce(member.google_id, "") <> ""
}) AS people;
