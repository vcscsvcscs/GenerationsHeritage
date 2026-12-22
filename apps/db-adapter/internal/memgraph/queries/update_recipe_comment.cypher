MATCH (p:Person)-[c:CommentedOnRecipe]->(r:Recipe)
WHERE id(p) = $personId AND id(r) = $recipeId
SET c.message = $message,
    c.edited = $edited
RETURN DISTINCT {
  message: c.message,
  sent_at: c.sent_at,
  edited: c.edited
} AS comment, {
  id: id(p),
  first_name: p.first_name,
  last_name: p.last_name
} AS commenter
