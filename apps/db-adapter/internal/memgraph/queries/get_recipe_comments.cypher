MATCH (p:Person)-[c:CommentedOnRecipe]->(r:Recipe)
WHERE id(r) = $recipeId
WITH p, c
ORDER BY c.sent_at
RETURN collect({
  comment: {
    message: c.message,
    sent_at: c.sent_at,
    edited: c.edited
  },
  commenter: {
    id: id(p),
    first_name: p.first_name,
    last_name: p.last_name
  }
}) AS comments
