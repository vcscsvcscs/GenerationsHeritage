MATCH (p:Person)-[r:Experienced]->(e:LifeEvent)
WHERE id(p) IN $personIds AND r.status = $status
RETURN collect(DISTINCT e.id) AS ids;
