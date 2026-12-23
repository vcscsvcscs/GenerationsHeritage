MATCH (p:Person), (r:Recipe)
WHERE id(p) = $personId AND id(r) = $recipeId
SET p.first_name = p.first_name
WITH p, r
MERGE (p)-[c:CommentedOnRecipe]->(r)
SET c += $Comment, c.edited = null
RETURN {
  message: c.message,
  sent_at: c.sent_at,
  edited: c.edited
} AS comment, {
  id: id(p),
  first_name: p.first_name,
  last_name: p.last_name
} AS commenter
