MATCH (e:LifeEvent {id: $id})
SET e.participants_rev = e.participants_rev + 1
RETURN e.id AS id;
