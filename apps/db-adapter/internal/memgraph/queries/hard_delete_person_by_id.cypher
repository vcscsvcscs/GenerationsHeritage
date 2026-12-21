MATCH (n:DeletedPerson)
WHERE id(n) = $id
OPTIONAL MATCH (n)-[:Experienced]->(event:LifeEvent)
OPTIONAL MATCH (event)<-[other:Experienced {status: "accepted"}]-(person)
WHERE id(person) <> $id
WITH n, event, count(other) AS others
WITH n, collect(CASE WHEN others = 0 THEN event END) AS orphans
FOREACH (orphan IN orphans | DETACH DELETE orphan)
DETACH DELETE n;
