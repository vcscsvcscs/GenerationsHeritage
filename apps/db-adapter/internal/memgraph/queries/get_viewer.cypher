OPTIONAL MATCH (n)-[:Admin]->(managed:Person)
RETURN [person IN people | id(person)] AS visible,
collect(DISTINCT {id: id(managed), has_login: coalesce(managed.google_id, "") <> ""}) AS managed;
