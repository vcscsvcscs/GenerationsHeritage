MATCH (p:Person)
WHERE id(p) = $personId
OPTIONAL MATCH (p)-[:Parent|Child|Sibling|Spouse *BFS]-(other)
WITH p, collect(DISTINCT other) AS others
UNWIND toSet([p] + others) AS member
OPTIONAL MATCH (member)-[r:Parent|Child|Sibling|Spouse]->()
WITH member, collect(r) AS links
RETURN collect(links) AS relationships, collect(CASE WHEN "Person" IN labels(member) THEN {
  id: id(member), first_name: member.first_name, last_name: member.last_name,
  profile_picture: member.profile_picture, has_login: coalesce(member.google_id, "") <> "",
  died: member.died
} END) AS people, collect({id: id(member), sex: member.biological_sex}) AS sexes;
