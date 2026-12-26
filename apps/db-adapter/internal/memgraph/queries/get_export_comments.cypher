MATCH (p:Person)-[c:Comment|CommentedOnEvent|CommentedOnRecipe]->(target)
WHERE id(p) = $userId
WITH c, target
ORDER BY c.sent_at
RETURN collect({
  type: type(c), message: c.message, sent_at: c.sent_at, edited: c.edited,
  target_id: id(target), event_id: target.id, first_name: target.first_name, last_name: target.last_name,
  name: target.name, description: target.description, from: target.from
}) AS entries;
