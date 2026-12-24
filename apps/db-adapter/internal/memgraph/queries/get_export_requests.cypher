MATCH (person1)-[request:RelationshipRequest]->(person2)
WHERE request.requested_by = $userId
WITH request, person1, person2
ORDER BY request.requested_at
RETURN collect({
  request: properties(request),
  person1: {id: id(person1), first_name: person1.first_name, last_name: person1.last_name},
  person2: {id: id(person2), first_name: person2.first_name, last_name: person2.last_name}
}) AS entries;
