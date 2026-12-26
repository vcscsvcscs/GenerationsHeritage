UNWIND people AS person
OPTIONAL MATCH (person)-[r:Parent|Child|Sibling|Spouse]->(other:Person)
WHERE other IN people
WITH person, collect(r) AS related
RETURN collect({
  id: id(person),
  first_name: person.first_name,
  middle_name: person.middle_name,
  last_name: person.last_name,
  born: person.born,
  biological_sex: person.biological_sex,
  died: person.died,
  profile_picture: person.profile_picture,
  has_login: coalesce(person.google_id, "") <> ""
}) AS people,
collect(related) AS relationships;
