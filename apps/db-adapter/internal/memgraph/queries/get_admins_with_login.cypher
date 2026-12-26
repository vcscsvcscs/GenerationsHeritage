MATCH (admin:Person)-[:Admin]->(p:Person)
WHERE id(p) = $personId AND coalesce(admin.google_id, "") <> ""
RETURN collect({
  id: id(admin), first_name: admin.first_name, last_name: admin.last_name,
  profile_picture: admin.profile_picture, has_login: true
}) AS people;
