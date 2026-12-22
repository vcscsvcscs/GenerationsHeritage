MATCH (n:Person)
WHERE n.invite_code = $invite_code AND $invite_code <> "" AND coalesce(n.google_id, "") = ""
SET n += $props
RETURN n AS person