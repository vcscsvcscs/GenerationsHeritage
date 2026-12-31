# Execution plan: user settings, health records and family health patterns

Branch: `feature/settings-and-health-records`, from `origin/main` (`d871a1c`).

## 0. Progress

| Phase | Status | Notes |
|---|---|---|
| 0. Profile access | Done | Integration suite passes on Memgraph 3.12, CI uses 3.15. The note on restricted profiles moved to phase 1 |
| 1. Settings and privacy notice | Done | Reviewed. The storage limit is only shown, nothing enforces it yet. A saved language wins over the one in the address |
| 2. Account data and profile admins | Done | Reviewed. Deleting leaves an empty `DeletedId` node, as Memgraph otherwise gives the id of the newest deleted person to the next one. Nobody can edit a recipe whose author left. Registration trusted the Google id sent by the form, which was fixed with the MCP server |
| 3. Lineage on parent links | Done | Reviewed. Sibling links are created whatever the lineage, so phase 6 must not take them as biological |
| 4. Terms and health records backend | Done | Reviewed twice. A new child is only linked at once to siblings without a login, the others get a request |
| 5. Health records in the app | Done | Reviewed. Not tried with a screen reader, a real phone or Safari |
| 6. Family health patterns | Done | Reviewed, and the whole branch too. Not tried with a screen reader, a real phone or Safari. A step sibling can count as biological after the shared step-parent was deleted for good |

Everything is built on one branch, one or more commits per phase. Each phase is reviewed before the next one starts.
Where the text below disagrees with the notes in this table, the table is right.

## 1. Goals

- Record conditions, allergies and infections per person, in a form that can be compared across relatives.
- Let family members notice patterns: who had what, at what age, on which side of the family.
- Each person decides who sees each record. The default is nobody else.
- A settings page where people control their account, their data and who manages their profile.

Not goals: risk percentages, diagnosis or advice. The app shows what was recorded and nothing more. Software that
predicts a person's risk may count as a medical device in the EU.

## 2. Decisions

| Topic | Decision |
|---|---|
| Storage | Separate `(:HealthRecord)` nodes, never properties of `Person`, so queries returning a person cannot leak them |
| Life events | Not used for health data. A record may link to one event, shown only to those who may see both |
| Condition names | No curated list. Users search and pick, and add a term or another name for one when it is missing |
| Term visibility | Terms are shared by everyone using the app. They hold a name and category, never who added or uses them |
| Patterns | Records are grouped by the term they point to |
| Encryption and backups | Unchanged. The privacy notice describes them as they are |
| Life events and recipes | Keep their own visibility rules |
| Visibility | `private` (default), `close` (parents, children, siblings, spouse), `family` (`close` and blood relatives) |
| Summaries | Built only from records the viewer may open. No anonymous counts: in a small family they identify people |
| People with a login | Only they can read private records, add, change or delete. Profile admins cannot |
| People without a login | Profile admins maintain the records |
| The dead | The same two rules. Admins can set the date of death, so it must not open private records |
| Consent | Nobody can write a record before consenting. Withdrawing deletes the own records |
| Claiming a profile | All its records become `private` until the new owner reviews them |
| Old fields | `allergies`, `medications`, `medical_conditions` are removed from the person. No data to migrate |

"No data to migrate" relies on the earlier plan's note that there are no users yet. Confirm before phase 1.

## 3. Data model

```
(:Person)-[:HasHealthRecord]->(:HealthRecord)-[:About]->(:ConditionTerm)

ConditionTerm {
  id            UUID, unique
  category      condition | cancer | allergy | mental_health | infection | medication
}
(:ConditionName { key, text, language })-[:Names]->(:ConditionTerm)   at least one per term
key is the category and the name in lower case without accents, unique

HealthRecord {
  id            UUID, unique
  onset_age     integer, or null
  date          YYYY, YYYY-MM or YYYY-MM-DD, or null
  certainty     diagnosed | family_says
  cause_of_death  boolean
  visibility    private | close | family
  note          text
  event_id      linked life event, or null
  version, updated_at, updated_by_id
}
```

The list of terms starts empty. Adding one:

- Search ignores case and accents and matches every name of a term.
- Similar terms are shown before a new one can be created, as duplicates split the patterns.
- The same name in the same category is rejected, also for two people adding it at once.
- Anyone can add another name, such as the Hungarian or everyday one. Nobody can rename or delete in the app.
- A name is at most 80 characters. The form says that everyone can see it and that it must not describe a person.

```
(:Person)-[:HasSettings]->(:UserSettings { language, theme, notice_version, notice_accepted_at, health_consent_at })
```

Settings are a separate node for the same reason as health records: a person is returned to relatives whole.

`blood_type`, `height` and `weight` stay on the person and follow the profile access rule.

Parent and child links gain `lineage`: `biological` (also when unset), `adoptive`, `step`, `unknown`. Both directions
of a link are written together. Only `biological` links are followed for patterns. Profile access ignores it.

## 4. Access rules

The db-adapter decides. The app only passes `X-User-ID`.

| Viewer of a record | `private` | `close` | `family` |
|---|---|---|---|
| Owner (or admin, if there is no login) | yes | yes | yes |
| Parent, child, sibling, spouse | no | yes | yes |
| Other blood relative | no | no | yes |
| Spouse of a relative, anyone else | no | no | no |

- A record the viewer may not see answers 404, the same as a missing one.
- Responses never say how many records are hidden.
- Kinship can be changed by others: whoever manages a relative without a login can link people to that relative.
  So once someone has a login, nobody connects relatives to them without their agreement, and automatic sibling links
  between two people with a login have to be accepted. What remains is `family` through a shared relative without a
  login. The manager of the records therefore sees by name who can read them.
- Notes and record contents are never written to logs.

## 5. What is missing today

| Area | Today | Needed |
|---|---|---|
| Settings page | None. Theme and logout sit in the top right corner | One page for everything below |
| Language | Two message files and an unused `switchToLanguage` | A picker |
| Theme | Stored in the browser | Also in the settings page |
| Own profile | Opened through the tree | A link from settings |
| Privacy notice | Message keys exist, no page. `cookiesAlert.svelte` is an empty, unused placeholder | A page in both languages |
| Data export | None | Download of one's own data |
| Account deletion | No way to delete oneself in the app | Delete account |
| Profile admins | The API can list and remove them, the app cannot | See who manages you, and remove them |
| Sessions | Logout ends one. `invalidateUserSessions` is unused | Log out everywhere |
| Storage limit | Set at registration, shown as "Limit" on the profile | Show used and available space |

## 6. Phases

Each phase leaves the app working.

### Phase 0: profile access
- Only close family and profile admins get the detailed profile, everyone else the base profile.
- The same rule for the media of a person.

Done when: the integration tests pass, including `integration-tests/profile_access.go`.

### Phase 1: settings page and privacy notice
- Show "only close family can see details" on a restricted profile.
- `routes/(app)/settings`, reached from the tab bar.
- Language picker, theme, link to the own profile, log out, log out everywhere, storage used.
- `routes/privacy`, readable without logging in, linked from the login page, registration and settings.
- Registration requires accepting the notice. The version and time are stored. A changed notice asks again.
- A cookie note replaces the placeholder. Only the session and theme cookies exist, so it informs and does not ask.
- `GET` and `PATCH /settings`, only for the logged in user.

Done when: language and theme survive logging in on another device, and nobody can register without the notice.

### Phase 2: account data and profile admins
- Export: a download with the profile, relationships, life events, comments, recipes and links to own media.
  Other people appear by name only.
- Delete account: typed confirmation, then removes the profile, own media, comments and sessions. Shared life
  events stay with the others. Recipes stay, without an author. The screen says all of this before confirming.
- Deleting the account also removes the person from the tree, which can split it. The screen says so.
- Recipes that nobody else is connected to are deleted with the account, as nobody could reach them.
- Profiles that would be left without an admin are listed before deleting, and can be handed over to someone.
- List profile admins and remove them.
- Once a person has a login, only they can add admins or delete their account. Today any admin can do both.

Done when: integration tests cover deletion and the admin rules, and an exported file holds no private data of others.

### Phase 3: lineage on parent links
- `api/openapi.json`: `lineage` on `FamilyRelationship`, then regenerate the Go and TypeScript types.
- Set it when creating or editing a relationship (`relationship.go`, `lib/relationship/Modal.svelte`).
- Keep it through the consent flow (`RelationshipRequest`).
- The lineage and notes of a relationship are only sent to viewers who may see the detailed profile of both people.
  Otherwise every in-law would learn who is adopted. Narrow the text of the privacy notice accordingly.
- Draw adoptive and step links differently in the tree.

Done when: a link can be marked adoptive and both directions agree after reload.

### Phase 4: terms and health records backend
- Queries and constraints, and `health_record.go` in `internal/memgraph` and `internal/api`.
- `POST /condition-terms/search` (not a query string, those end up in logs), `POST /condition-terms`, `POST /condition-terms/{id}/names`, with a result limit.
- `GET` and `POST /person/{id}/health-records`, `PATCH` and `DELETE /health-record/{id}`.
  Changes carry a version, as life events do.
- One access function for all record endpoints, implementing section 4.
- Hard delete removes the records. Soft delete hides them. Export includes them.
- Claiming a profile resets visibility in the same transaction.
- Remove the three old fields from the schema.

Done when: integration tests cover every cell of the table in section 4, plus claim, delete, a profile admin of a
person with a login, and duplicate terms.

### Phase 5: health records in the app
- SvelteKit proxy routes under `routes/api/`.
- "Health" section on the profile: list, add, edit, delete.
- Search and pick for the condition, with adding a term or another name.
- Visibility chosen per record, listing by name the people with a login who can see it now.
- Explicit consent before the first record, stored as `health_consent_at`. It can be withdrawn in settings,
  which deletes the records after a confirmation.
- A review prompt after claiming a profile.
- Messages in `messages/en.json` and `hu.json`.

Done when: add, share and delete work in a browser with two accounts, on desktop and mobile widths.

### Phase 6: family health patterns
- `GET /family-health`: visible records of the viewer's biological relatives, each with degree and side
  (maternal, paternal, both, own line). Side comes from the path, using the parent's recorded sex.
- View grouped by condition: relatives, ages at onset, side, cause of death.
- Selecting a condition highlights those people on the tree.
- Infections and medications are left out.
- Fixed text on the view: the data is incomplete, and it is something to raise with a doctor, not a diagnosis.

Done when: tests with a three-generation family give the right degree and side, adoptive links are excluded, and
a `private` record changes nothing for anyone else.

## 7. Privacy notice

Ships in phase 1 and is extended in phase 5. Encryption and backups stay as they are, so the notice has to describe
them accurately and promise nothing more. It states:

- Who runs the service and how to contact them: Vargha Csongor, varghacsongorcsaba@gmail.com.
- What is stored: account data from Google, profile, relationships, events, media, and later health data.
- Who can see it, matching the access rules.
- Where it is stored and which services are involved: Cloudflare, Google sign in, OpenFreeMap. Check the list
  against the deployment before publishing.
- That deleted data stays in backups until they rotate out: 60 daily snapshots on the server and weekly copies in
  Cloudflare R2, of which the last 26 are kept (`deploy/README.md`). So up to about half a year.
- What protection is in place, checked against the deployment. No claim of encryption that was not verified.
- The rights to see, correct, export and delete data, how to use them, and the right to complain to the
  authority (NAIH in Hungary).
- That health data is stored only with explicit consent, and how to withdraw it.
- That profiles of relatives without a login are entered by their admins.
- The age below which a parent or guardian has to consent.

Health data is a special category under GDPR (Article 9), so having someone who knows data protection law read the
notice and consent text is still worth it.

## 8. Open questions

| Question | Default if unanswered |
|---|---|
| May an account deletion keep the name in the tree? | No, deletion removes the person |
| May blood relatives see a dead person's records without an admin opening them? | No, `private` until opened |

## 9. Deferred

- A limit on how many terms one person can add.
- Merging or removing duplicate or unwanted terms in the app. Until then this is done in the database.
- Family health export for a doctor's visit.
- Genetic test results or DNA files.
- Notifications about newly shared records.
