MATCH (r:Recipe)
WHERE id(r) = $id
SET r += $props
%s
RETURN r AS recipe
