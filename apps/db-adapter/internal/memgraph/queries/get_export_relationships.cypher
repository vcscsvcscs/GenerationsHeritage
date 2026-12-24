MATCH (p:Person)-[r:Parent|Child|Sibling|Spouse]->(relative:Person)
WHERE id(p) = $userId
WITH r, relative
ORDER BY id(relative)
RETURN collect({
  type: type(r), properties: properties(r), first_name: relative.first_name, last_name: relative.last_name
}) AS entries;
