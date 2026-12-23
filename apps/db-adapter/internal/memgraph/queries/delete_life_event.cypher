MATCH (e:LifeEvent {id: $id})
DETACH DELETE e;
