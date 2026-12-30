# Execution plan: globe map, shared life events, comments

Branch: `feature/globe-map`, up to date with `origin/feature/recipes` (`b8633cd`).
Status: planning, revised after independent Go and Svelte reviews. No feature code written.

## 0. Status: built, with these differences from the plan

There are no users and no data yet, so everything was built on one branch instead of being released in steps.
Where the text below disagrees with this list, this list is right.

- No migration, cutover or config switch. `life_events` is gone from the person properties.
- `PATCH /life-event/{id}` takes a version and only the changed fields. Stops and location are replaced whole.
- The database runs in memory, saved to disk by snapshots and the write-ahead log, in its own folder
  (`/var/lib/memgraph/in-memory`) and with a fixed Memgraph version. On-disk mode reused ids after a restart, so new
  people replaced existing ones, and it lost links when a person was edited. Old on-disk data is not moved over, and
  sessions from before the switch have to be cleared: they contain person ids.
- Relationships need consent. `POST /relationship` only creates one directly if the user answers for both people:
  themselves, and profiles they manage that have no login. Otherwise it stores a `RelationshipRequest` edge, which no
  family query follows, until everybody else accepted. A declined request blocks asking again.
  `verified` on a relationship is set by the server and means that both sides agreed.
- Events have photos, videos and audios, stored under `events/{event id}/`. Files need an existing event.
  Stops have photos too, stored in the folder of their event.
- Train, bicycle, walking and horse were added as transport modes.
- OpenFreeMap is accepted as the source of the map images. The app says that it sees the IP address and the area.
- The map library is MapLibre GL JS 6. Its worker file has to be served as it is, minifying it again breaks it.
- Not done: an automated browser test in CI. The flows were tried by script in Chromium only.

## 1. Goals

- New **Map** tab next to the family tree: a zoomable globe, usable on mobile.
- Life events gain type, importance, GPS location and location description.
- New `travel` type containing other events; legs drawn with a style per transport mode
  (car, plane, submarine, ship, motorbike, bus, RV).
- Selector in an upper corner: me, multi-select people, close family, ancestors, descendants.
  Filters: type, importance, date range.
- Events can be shared. A tagged family member accepts, then every accepted person can edit.
- Comments on events ("perspectives").
- Profile comments become usable in the frontend, and related bugs are fixed.

## 2. Decisions

| Topic | Decision |
|---|---|
| Event storage | Separate `(:LifeEvent)` nodes, no longer a list on `Person` |
| Event identity | `id` UUID property, unique constraint. Migrated events get deterministic UUIDs |
| Travel stops | Embedded list on the travel event, one level deep, explicit user-controlled order |
| Transport | Per stop: how you arrived there. Ignored on the first stop |
| Dates | Strings `YYYY`, `YYYY-MM` or `YYYY-MM-DD`, or null when unknown |
| Close family | Parents, children, siblings, spouses |
| Accepted people can tag others | Yes. The picker warns that the person's visible family will also see the event |
| Edits need approval | No. Show "last edited by" |
| Comments | One editable comment per person per event, profile or recipe; server-set timestamps |
| Place-name search | Out of scope (would send typed text to a third party) |
| Map | MapLibre GL JS globe, OpenFreeMap tiles. Short spike on current v6, else v5; then pin it |
| Selector state | `sessionStorage`. Not in the URL: person ids would reach logs and history |
| Notifications | In-app badge and list only |

## 3. Data model

```
(:Person)-[:Experienced {status, invited_by, invited_at, responded_at}]->(:LifeEvent)
(:Person)-[:CommentedOnEvent {id, message, sent_at, edited}]->(:LifeEvent)
```

`LifeEvent`: `id, from, to, description, type, importance, location{lat,lng,description}, stops[],
version, participants_rev, created_by, updated_by, updated_at`.

- `type`: `work_study | holiday | personal | travel`; default `personal`
- `importance`: `very_important | important | medium | small`; default `medium`
- `stops[]`: event fields (not `travel`) plus `transport`; a location is optional
- `lat`/`lng` use `format: double`; plain `number` generates `float32`
- Limits on stop count, participants, `person_ids` and text length, defined in the spec

## 4. Sharing rules

### Invite transitions

| Action | Who | From -> to | Otherwise |
|---|---|---|---|
| Create event | Manager of the profile, or the person | none -> accepted | |
| Tag | Accepted participant who can see the person's profile | none -> pending | Already pending/accepted: 200, unchanged. Declined: 409 |
| Tag a managed profile without a login (`google_id` empty) | Its manager | none -> accepted | |
| Accept | Invitee; a manager only if the invitee has no login | pending or declined -> accepted | Repeat: 200 |
| Decline | Same as accept | pending -> declined | Repeat: 200. From accepted: 409, use leave |
| Withdraw | Any accepted participant | pending -> none | 409 |
| Leave | The participant or their profile manager | accepted -> none | Last accepted person: 409, must delete |
| Delete event | Last accepted participant only, with `version` | removes event, invites, comments | 409 |

Nobody can remove another accepted person. A declined person can change their mind, but cannot be nagged.

### Visibility and editing
- Edit: accepted participants and managers of their profiles.
- View: anyone who can see an accepted participant, plus pending or declined invitees.
- Pending/declined tags are visible only to accepted participants and the invitee.
- People the viewer cannot see are returned as `{hidden: true}` with no id, name or dates. This also covers
  commenters, `created_by`, `updated_by` and `invited_by`. Exception: an invitee always sees the
  inviter's name, because visibility is not symmetric.
- Lists use an opaque entry id and `is_mine`, never the person id, as the UI key.
- Soft-deleted people do not count as participants, cannot act, and are not shown. Hard delete
  removes events left with no participants, in the same transaction.

### Concurrency
- Edit is one conditional query on `version`. Return 404, 403 and 409 distinctly. A 409 contains the
  current event.
- Every participation change first writes `participants_rev` on the event, then checks and changes
  status in the same transaction. This serialises concurrent invites and leaves without causing
  false edit conflicts.

### Authorization
- Compute the viewer's visible-id set **once per request** (tree plus managed profiles). Use it for
  filtering and redaction instead of calling `CouldSeePersonsProfile` per person.
- Search silently omits unauthorized ids. New routes use 403, or 404 when existence is private.
- Database errors must surface as 5xx, not as "not an admin".

## 5. Phases

### Phase 0: database and release safety (before any feature work)
1. **Storage mode.** `compose.yaml` runs `ON_DISK_TRANSACTIONAL`. In the Go review's tests, updating a node there
   hid its relationships; `main_test.go` already works around the same bug. Confirm what production runs, then
   compare relationship counts with a backup to find existing damage.
2. Move to `IN_MEMORY_TRANSACTIONAL`, check that the data fits in memory, pin the Memgraph image, and
   use the same mode and version in compose and tests.
3. Backup: stop services, copy the volume, rehearse a restore. Compare node ids and edge counts per type,
   because sessions, `X-User-ID` and R2 keys use internal node ids. `DUMP DATABASE` is not enough.
   The storage move needs the same check.
4. CD: `cloudflare_cd.yml` deploys production whenever any PR touching `apps/app**` merges, whatever its
   base branch. Restrict production to `main` and staging to `stage`.
5. CI: trigger both apps on `api/**`; add `svelte-check`, a build, and a generated-code drift check. Add a
   pinned TypeScript generation script. `TestIntegration` must fail, not pass, when setup fails.
   Remove hardcoded node ids from integration tests.

### Phase 1: bug fixes and profile comments (independent, ships first)
1. Backend and proxy fixes from section 6.
2. Return the recipe comment shape for profiles: `{comment, commenter}[]`, Unix seconds. Correct the spec.
3. `lib/comments/Comments.svelte`, taking `list/post/edit/remove` functions, keyed on an opaque id, reloading
   when its subject changes. Move recipes onto it.
4. Comments section in the profile modal, which needs `currentUserId` passed in.

### Phase 2: events and sharing (backend, additive)
1. Schemas and endpoints: `POST /person/{id}/life-events`, `GET/PATCH/DELETE /life-event/{id}`,
   `POST /life-events/search {person_ids}` (each event once), invite actions, pending list, event comments.
2. PATCH: generalise `recipe_clear.go` so null clears a field. `location` and `stops` are replaced whole.
   Validate the merged event, not just the patch.
3. `validateLifeEvent`: enums, coordinates, partial-date order, stops only on travel, transport only on stops.
4. Tree endpoint: return every family relationship between visible people. Today it only follows paths
   from me and my ancestors, so presets for other people would be wrong.
5. A `migrate` subcommand running one auto-commit statement at a time. Create the `LifeEvent(id)`
   constraint and index; the existing constraint and index files are never executed.
6. The same subcommand moves events, in one transaction per person: create nodes, then remove the old list.
   Ids come from person id plus index, so re-runs are safe. Includes `:DeletedPerson`. Imports and reports
   odd rows (blank text, missing or reversed dates). Does not merge lookalikes.
7. A config switch makes the adapter reject `life_events` writes with 400. Off until cutover.
8. Integration tests for every row and rule in section 4, concurrency, and running the migration twice.

### Phase 3: app shell, editor and invites (frontend)
1. `routes/(app)/` layout: one header, Family tree and Map tabs, bottom dock on mobile, invite badge.
   The Map tab stays hidden until phase 4.
2. `FamilyTreeStore` in layout context, holding raw people, relationships and tree viewport. Mutations update
   the store, so switching tabs cannot bring back deleted people. The layout load must not read `event.url`.
3. Move the profile modal out of `<SvelteFlow>` into the layout, so the map can open it too.
4. `(app)/+error.svelte`, `error(status)` on failed loads; delete the dead `browser` guard.
5. Event editor as its own dialog with its own Save, separate from the profile draft. Events are added after a
   person has been created. Fields: type, importance, partial dates, location (map pick, GPS, typed),
   reorderable stops, "Who was there?".
6. Warn about unsaved changes on Close, Back and tab change.
7. On 409: keep the draft, show who changed it, offer reload or overwrite.
8. Invite list and event comments ("How I remember it").

### Phase 4: globe, selector and filters
1. `Globe.svelte`, imported dynamically in `onMount` so it stays out of the Worker bundle.
2. Pure, tested modules: `toGeoJson.ts`, `familySelection.ts`, `filters.ts`.
   - Selection normalises relationship case and direction (`Parent` is child->parent, `Child` is
     parent->child) and derives siblings from shared parents. Limited to people the viewer can see.
   - Longitudes are unwrapped where a line crosses 180 degrees. Plane legs are great-circle arcs.
   - Stops without a location are skipped, and the line connects the neighbours.
3. Each mode is distinguished by colour, icon and dash; dash alone is not readable for seven modes.
4. Clusters that cannot separate (same coordinates) open a list. A shared event is one marker with avatars.
5. Fixed hex palettes for light and dark: MapLibre rejects daisyUI's `oklch()`. Watch `data-theme` and
   `prefers-color-scheme`; re-add custom layers after `setStyle`.
6. `MapControls.svelte`: card on desktop, bottom sheet on mobile. Range filter includes any overlap, with an
   "include undated" switch.
7. Mobile and accessibility: `dvh`, `viewport-fit=cover`, safe areas, 44px targets, visible attribution,
   reduced motion, focus-managed dialogs, and a keyboard-accessible event list beside the map.

### Phase 5: finishing
English and Hungarian text in every phase, checked here. Playwright mobile smoke test with mocked API. The full
invite, accept, both edit, both comment flow is covered by Go integration tests; there is no seeded browser test
environment today. Remove the old `life_events` field and the config switch.

## 6. Existing bugs to fix in phase 1

Comments
- Proxy POST reads an already consumed body, so it fails after saving; it also passes an object to `Response`.
  Rewrite the route with the helpers in `lib/server/proxy.ts`.
- Re-posting keeps an old `edited` value. Editing a missing comment creates one. Deleting a missing one gives 200.
- Posting to a soft-deleted profile returns 200 and saves nothing.
- Empty messages and client-set timestamps are accepted. Set timestamps on the server.
- Commenter details, including birth and death dates, are returned without a visibility check.
- The spec's relationship field names do not match what Go returns.

Related
- `delete_relationship.cypher` also deletes profile comments between the two people.
- `update_relationship.cypher` also writes to comment and admin edges. Limit both to the four family types.
- Date pickers use `toISOString()`, so in Hungary they save the **previous day**. Affects create profile, edit
  profile and first login. Add one tested local-date helper. Already saved dates cannot be corrected safely.
- Two family-tree handlers never close their database session.
- Expired sessions make API routes redirect to the login page instead of returning 401.

## 7. Release order

| PR | Content | Release notes |
|---|---|---|
| 1 | Phase 0 | Storage move needs a maintenance window and owner approval |
| 2 | Phase 1 | Adapter first, then frontend |
| 3 | Phase 2 | Adapter only. Additive, old frontend keeps working. No migration yet |
| 4 | Phase 3 | Cutover, below |
| 5 | Phase 4 | Frontend only |
| 6 | Phase 5 | Removes the old field |

**Cutover for PR 4:** stop the adapter, back up, run `migrate`, start the adapter with old writes rejected, deploy
the frontend. Until the frontend is live, old pages show no events and saving them fails visibly instead of losing
data. **Rollback:** restore the volume, but only before users write new events; afterwards fix forward.

Nothing in this plan touches production without explicit approval from the owner.

## 8. Deferred

"Only events shared by all" filter, shareable map URLs, place-name search, extra transport modes
(train, walking), email notifications.
