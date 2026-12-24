UNWIND $ids AS eventId
MATCH (r:HealthRecord {event_id: eventId})
REMOVE r.event_id;
