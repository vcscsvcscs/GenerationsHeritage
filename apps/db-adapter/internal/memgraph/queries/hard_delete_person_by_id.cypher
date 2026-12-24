MATCH (n:DeletedPerson)
WHERE id(n) = $id
OPTIONAL MATCH (n)-[:HasSettings]->(settings:UserSettings)
DETACH DELETE settings
WITH DISTINCT n
OPTIONAL MATCH (n)-[:HasHealthRecord]->(record:HealthRecord)
DETACH DELETE record
WITH DISTINCT n
OPTIONAL MATCH (n)-[:Experienced]->(event:LifeEvent)
OPTIONAL MATCH (event)<-[other:Experienced {status: "accepted"}]-(person)
WHERE id(person) <> $id
WITH n, event, count(other) AS others
WITH n, collect(CASE WHEN others = 0 THEN event END) AS orphans
OPTIONAL MATCH (n)-[:Created|Likes]->(recipe)
WITH DISTINCT n, orphans, recipe
OPTIONAL MATCH (recipe)<-[:Created|Likes]-(someone)
WHERE id(someone) <> $id
WITH n, orphans, recipe, count(someone) AS others
WITH n, orphans, collect(CASE WHEN others = 0 THEN recipe END) AS unreachable
WITH n, orphans, unreachable,
  [orphan IN orphans | orphan.id] AS deletedEvents, [recipe IN unreachable | id(recipe)] AS deletedRecipes
FOREACH (orphan IN orphans | DETACH DELETE orphan)
FOREACH (recipe IN unreachable | DETACH DELETE recipe)
DETACH DELETE n
// After a restart Memgraph hands out ids from the highest one still in use. This marker keeps a new person or recipe
// from getting a deleted id, and with it the old sessions, media and references.
CREATE (:DeletedId)
RETURN deletedEvents, deletedRecipes;
