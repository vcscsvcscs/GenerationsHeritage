# Execution plan: MCP server in the app

Branch: `feature/mcp-server`, from `origin/main` (`dafbad6`).

## 0. Progress

| Phase | Status | Notes |
|---|---|---|
| 0. Spike | Done | Connected from Claude on the web, with made-up data. The new flag can only be checked in production, in phase 4. See section 12 |
| 1. Connecting an account | Done, except the namespaces | Tried locally. The two `OAUTH_KV` namespaces are still missing (section 8). Without them everything stays off. See section 13 |
| 2. Reading | Done | Tried with two made-up accounts and a stand-in for the db-adapter, not yet with a real one. See section 14 |
| 3. Settings and privacy notice | Done, except the owner's review | Notice `2027-01-01` asks everyone again. See section 15 |
| 4. Release | Prepared | The registration gap is closed, and production is set up in `wrangler.jsonc` and `deploy/README.md`. It stays off until the owner adds `OAUTH_KV` (section 8), and then has to be tried in production |
| 5. Writing | Done, not tried with a real client | Released together with reading, but only for those who tick the box. See section 16 |

One or more commits per phase. Each phase is reviewed before the next one starts.
Where the text below disagrees with the notes in this table, the table is right.

## 1. Goals

- A family member adds `https://csalad.varghacsongor.hu/mcp` to Claude or another MCP client, signs in with their
  existing account, and asks questions about their family: "who were my great-grandparents?", "what recipes came
  from grandma's side?".
- Later the same client can add people, life events and recipes, if the person allowed it.
- The client sees and changes at most what the person can in the app. The db-adapter keeps deciding that.
- Everyone can see which clients are connected, and disconnect them.

Not goals: a chat inside the app, a public listing in a connector directory, access without a person signed in.

## 2. Decisions

| Topic | Decision |
|---|---|
| Where it runs | Inside the SvelteKit app, on the same address. No new service to deploy, no change to the db-adapter |
| Protocol | MCP `2026-07-28`, stateless Streamable HTTP. Older clients (2025) are served from the same code |
| MCP library | `@modelcontextprotocol/server` 2.x with `zod` 4. The older `@modelcontextprotocol/sdk` package is v1 |
| Sign-in | OAuth 2.1, where the app is the authorization server. Google stays the way to log in |
| OAuth library | `@cloudflare/workers-oauth-provider` 1.x (`OAuthAuthorizationServer` and `OAuthResourceServer`). Not written by hand |
| Token storage | A new KV namespace, `OAUTH_KV`. The library stores tokens only as hashes |
| Client registration | Client ID Metadata Documents. Dynamic registration for clients without them only if `MCP_OPEN_REGISTRATION` is set, as it lets anyone write to the store |
| Permissions | `family:read` always. `family:write` is a box on the consent page, not ticked by default |
| Health data | Left out completely, also from what other tools return. See section 9 |
| Never offered | Deleting, profile admins, accepting requests or invites, settings, account deletion and export, file upload |
| Tokens | Access token 1 hour. The connection ends 30 days after connecting, however often it is used |
| Language | Tool names, descriptions and errors in English, for the model. Pages for people in English and Hungarian |

## 3. How it fits together

```
MCP client ── POST /mcp + token ──> hooks.server.ts: mcpHandle
                                       ├─ token valid, for this address?      OAUTH_KV
                                       ├─ current privacy notice accepted?    GET /settings
                                       └─ tool ── X-User-ID ──> db-adapter (decides access, as today)
```

| Path | What it does | Handled by |
|---|---|---|
| `/mcp` | The tools | `mcpHandle` |
| `/.well-known/oauth-protected-resource/mcp` | Tells clients where to sign in | Library |
| `/.well-known/oauth-authorization-server` | Tells clients how to sign in | Library |
| `/oauth/token`, `/oauth/register` | Tokens, revoking, registration | Library |
| `/authorize` | Consent page | A SvelteKit route |

New code:

```
src/lib/server/mcp/
  oauth.ts       the two library objects, scopes, address of the server
  handle.ts      mcpHandle, first in the sequence of hooks.server.ts
  server.ts      builds the McpServer of one request, with the tools its scopes allow
  shape.ts       what leaves the app: lists of allowed fields
  tools/         people.ts, events.ts, recipes.ts, comments.ts
src/routes/authorize/                 consent page
src/lib/settings/ConnectedApps.svelte
```

Tools call the db-adapter through the existing `client`. They do not call the app's own `/api` routes, which expect
the login cookie. The user id comes only from the token, never from a tool's arguments.

## 4. What stands in the way

Found by reading the code and the libraries. The first four would each break the sign-in.

| Problem | Solution |
|---|---|
| SvelteKit answers 403 to a form `POST` without a matching `Origin`, before any hook runs. The token endpoint gets exactly that | Set `csrf.checkOrigin` to `false` and make the same check in our first hook, for everything except `/oauth/token` |
| After login the app always goes to `/`, so the consent page would be lost. The same after accepting the privacy notice and after registering | Remember the target in a short-lived `httpOnly` cookie. Only a path starting with `/authorize?` is accepted |
| Paraglide may add a language to the address, and the library rejects a request that arrives anywhere but at `/authorize` | `exclude` it in `createI18n`, and take the language of the page from the settings |
| The OAuth library imports `cloudflare:workers`, which Node cannot load in `vite dev`, in `vitest` and while building | Load it with `import()` only when a request needs it. In `vite dev` the MCP paths answer 404. Try them with `wrangler pages dev` |
| Metadata documents need the `global_fetch_strictly_public` flag. It changes how the app reaches other hosts in its own zone, and `api-csalad.varghacsongor.hu` is one | The app already sends its Access token, so it should still answer. The flag does nothing locally, so production gets it only together with `OAUTH_KV`. If the app fails with it, leave it out and use dynamic registration only |
| `app.d.ts` declares `platform.ctx`, but the adapter's worker passes `platform.context` | `context` is added to the type. `cleanupMediaAfterHardDelete` still looks for `ctx`, so in production it waits for the cleanup instead of doing it afterwards. Harmless, and not changed here |
| The notice is only checked for cookie logins | Check it on every MCP request. If it is not accepted, the tool answers with the address where to do so |

The address of the server is fixed per environment in a new `APP_ORIGIN`, and `MCP_ENABLED` turns everything on. Both are
`vars` in `wrangler.jsonc` and not read when building, so CI needs no change. The address is never taken from the request.

## 5. Tools

Reading, with `family:read`:

| Tool | Returns | db-adapter |
|---|---|---|
| `whoami` | Own id and name | `GET /person/{id}` |
| `find_people` | People by part of a name, ignoring accents, with birth and death years to tell them apart | `GET /family-tree-with-spouses` |
| `get_family_tree` | People and links around a person, up to a number of steps | same |
| `get_person` | The profile, or the base profile with a note that the rest is not visible | `GET /person/{id}` |
| `get_life_events` | Events of up to 20 people, by type and date range | `POST /life-events/search` |
| `get_comments` | Comments on a profile, life event or recipe | the three comment endpoints |
| `list_recipes` | The family cookbook, names only | `GET /cookbook` |
| `get_recipe` | One recipe and its variations | `GET /recipe/{id}`, `/variations` |

Writing, with `family:write`:

| Tool | Does | db-adapter |
|---|---|---|
| `add_relative` | New person linked to an existing one | `POST /person_and_relationship/{id}` |
| `update_person` | Changes chosen fields | `PATCH /person/{id}` |
| `add_life_event`, `update_life_event` | An event on one profile. Tagging others is left to the app | `POST /person/{id}/life-events`, `PATCH /life-event/{id}` |
| `add_recipe`, `update_recipe` | A recipe on a profile | `POST /person/{id}/recipes`, `PATCH /recipe/{id}` |
| `write_comment` | Refuses if there is one already, as the db-adapter would replace it | the three comment endpoints |

Rules for all of them:

- The list only holds the tools the token allows. A write tool also checks the scope when it is called.
- Results are built from lists of allowed fields. Never sent: `google_id`, `invite_code`, `email`, `phone`, street
  address, `limit`, `religion`, `baptized`, `ideologies`, `blood_type`, `height`, `weight`, `skin_colour`. A field
  added to the API later stays hidden until someone adds it here. Coordinates of events are rounded to about 1 km.
- Photos, videos and audio are only counted. Their addresses need the login cookie, so a client could not open them.
- Long results are cut at a fixed size and say so, with a way to ask for the rest.
- Reading tools are marked `readOnlyHint`, updating ones `destructiveHint`, so that clients can ask before running them.
- Updates return the values before and after. Life events use their version, so a change made meanwhile is not lost.
- Errors of the db-adapter become short sentences the model can act on. "Not found" and "not allowed" stay the same
  answer wherever the db-adapter makes them the same.

## 6. Security

- **Text written by others.** A comment or note of a relative can hold instructions meant for the model. Free text is
  returned in its own fields with its author, tool descriptions say that it is data, and nothing destructive exists.
  This lowers the risk and does not remove it, which is why writing is off by default.
- **Consent page.** Shows the name of the client, its verified domain, where the access is sent and what is allowed. It
  warns when that is a program on the own computer. All of it is escaped, and the page cannot be put in a frame.
- **Tokens** only work for `/mcp`. The API routes and pages keep needing the cookie, and `/mcp` ignores the cookie.
- **Ending access.** "Log out everywhere" and deleting the account also end all connections. KV can take about a
  minute to show a change everywhere, so the settings page says that too.
- **Limits.** A Cloudflare rate limit on `/mcp` and `/oauth/*`. A tool makes a handful of backend calls at most: the
  free plan allows 50 outgoing requests for each incoming one, and KV may count too.
- **Logs** hold the name of the tool, the user id, status and duration. Never arguments or results.
- **Registration** used to trust the Google id sent by the form (see `health-records.md`). It now takes it from the
  login with Google, kept on the server for 30 minutes.
- **After restoring a backup** the `OAUTH_KV` namespace has to be cleared like `GH_SESSIONS`, as ids can change owners.

## 7. Phases

Each phase leaves the app working. Until phase 4 an `MCP_ENABLED` setting keeps all paths of section 3 at 404 in
production.

### Phase 0: spike
- Both libraries in the built app, one `whoami` tool, a bare consent page.
- Run with `npm run preview` and connect with the MCP Inspector. Then a preview deployment, connected from Claude.
- Answer: does the build accept `cloudflare:workers`? Does the db-adapter still answer with the new flag? How much
  slower does the worker start, as every page of the app pays for the added code?

Done when: Claude shows the name of the signed-in person. If the libraries do not fit into the app, stop and move
`/mcp` into its own Worker, the layout the OAuth library recommends. The tools stay the same.

### Phase 1: connecting an account
- `OAUTH_KV` for preview and production, `APP_ORIGIN`, the hook with its own origin check.
- Returning to the consent page after login, registration and accepting the notice.
- The consent page in both languages, with Allow and Deny.
- Tests: the whole flow, a wrong redirect address, a foreign `Origin` on normal forms still refused, a return
  target on another site refused, a cookie without a token refused on `/mcp`.

Done when: connecting works for someone who is logged in, logged out, and has an outdated notice.

### Phase 2: reading
- The reading tools, `shape.ts` and the notice check.
- Tests: every tool against a mocked db-adapter, and one test that feeds in every field of the API types and compares
  what comes out with the allowed list.
- Try it with about ten real questions in English and Hungarian, and adjust the descriptions where the model picks
  the wrong tool.

Done when: two accounts that see different parts of a family get different answers, matching the app.

### Phase 3: settings and privacy notice
- "Connected apps" in the settings: name, when connected, what it may do, disconnect. Also how to connect one.
- "Log out everywhere" and account deletion end the connections.
- Privacy notice in both languages and a new `NOTICE_VERSION`, which asks everyone again. It has to say:
  - connecting is voluntary, and data goes to the provider the person chose, under that provider's terms
  - this includes what the person can see about relatives, who were not asked
  - what is never sent, health records among it
  - relatives can connect clients too, so one's own visible data can leave the app that way
  - connections are stored at Cloudflare, for how long, and how to end them
  - the new cookies

Done when: a disconnected client gets 401 within about a minute, and no connection survives deleting the account.

### Phase 4: release of the read-only version
- Fix the registration gap of section 6.
- Right after the first deployment: does the app still load the family tree? If not, remove
  `global_fetch_strictly_public` (section 4).
- `wrangler.jsonc`: `APP_ORIGIN` and `MCP_ENABLED` for production. The rate limit. Check that bot protection lets Claude through.
- A section in `deploy/README.md`: creating the namespace, turning it off, ending all connections.
- Try it in production from Claude on the web, on a phone, and from Claude Code.

Done when: it works in production and has been used for a week without surprises in the logs.

### Phase 5: writing
- The writing tools and the `family:write` box on the consent page. Connections made before have to connect again.
- Tests: a read-only token neither lists nor runs a write tool, editing without permission is refused, two changes at
  once give a conflict, a comment is not overwritten.
- Try a comment that tells the model to change a profile, and note what the clients do.

Done when: "add my grandfather's brother, born 1931" works from Claude, and appears correctly in the tree.

## 8. What only the owner can do

- Create two KV namespaces and put their ids into `wrangler.jsonc`:
  `npx wrangler kv namespace create OAUTH_KV`, once for preview and once for production.
- Add the rate limit in the Cloudflare dashboard.
- Read the changed privacy notice, ideally with someone who knows data protection law.
- After deploying, go through the checks in `deploy/README.md`, log in with Google as someone new and as someone known,
  and try Claude on the web, on a phone, and Claude Code.

No change is needed in the Google console for production: Google still only sees the app's own login. A preview
deployment has another address, so logging in there needs that address added to the Google client.

## 9. Open questions

| Question | Default if unanswered |
|---|---|
| May health records be read, if a person ticks a separate box? | No. The consent they gave does not cover sending them to an AI provider, and relatives shared theirs with family |
| May data of living relatives be read, or only names and dates? | Yes, what the person sees in the app, except the fields left out in section 5 |
| Should a relative be able to keep their profile out of all MCP clients? | Not in this version. Worth it if anyone asks |
| Which clients have to work? | Claude (web, phone, desktop, Claude Code). Others if they follow the standard |

## 10. Deferred

- Health records, with their own scope and consent.
- Photos as images the model can look at.
- Tagging people on events, and answering requests and invites.
- Ready-made prompts, such as "write the story of this person".
- Import of a GEDCOM file or a scanned family tree through the client.

## 11. Sources

- [MCP 2026-07-28: changes](https://modelcontextprotocol.io/specification/2026-07-28/changelog) and
  [authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
- [TypeScript SDK v2](https://ts.sdk.modelcontextprotocol.io/v2/)
- [workers-oauth-provider](https://github.com/cloudflare/workers-oauth-provider)
- [What Claude expects of a server's sign-in](https://claude.com/docs/connectors/building/authentication)

## 12. Findings of phase 0

Tried with `wrangler pages dev`, a mocked db-adapter and two made-up people, locally and through a temporary Cloudflare
tunnel. The tunnel replaced the preview deployment of phase 0: it needs no namespaces and no change at Google.

| Question | Answer |
|---|---|
| Does the build accept `cloudflare:workers`? | Yes, if the library is only loaded by `import()` |
| Do both libraries work together in the hook? | Yes, for clients of 2025 and 2026. The MCP Inspector works too |
| Does the app recognise Claude Code? | Yes, by its real metadata document at claude.ai, and by dynamic registration |
| Do the compatibility flags reach production? | Yes, Cloudflare documents them as inherited. Bindings and `vars` are not |
| What does it cost? | About 1 MB of code (210 KB compressed). Starting the worker takes about 6 ms, the limit is one second |
| Does the db-adapter answer with the new flag? | Not known yet, see section 4 |
| Does Claude connect? | Yes, from the web. It uses its metadata document, not registration, and speaks MCP 2026-07-28 |

Also seen:

- Using a sign-in code twice ends the connection that was made with it. That is intended by the library.
- The server says that its list of tools can change while connected, which never happens. Because of that Claude opens a
  stream (`subscriptions/listen`) after using a tool. Turn `listChanged` off in phase 2.

## 13. Findings of phase 1

- `/authorize` has to be loaded by the browser itself. In-app navigation asks for another address, which the OAuth
  library refuses. So the forms for registering and for accepting the notice end with a full page load
  (`fullPageRedirect.ts`), and the consent page runs no scripts.
- The language of a page only depends on its address, and one without `/en` is Hungarian. The consent page takes it from
  the account, and before logging in from the last page of the browser (`mcp/language.ts`).
- `i18n.handle()` may only be called once. A second one made every English page Hungarian after the first visit to the
  consent page. It is now in `server/language.ts`, with a test.
- The page shows whose account is connected. If someone else logged in meanwhile, it is shown again instead of accepted.
- The page already promises what phase 2 has to keep: no health records, no changes, 30 days.
- Logging in through Google is only covered by unit tests, as Google does not know the local address. Registering and
  accepting the notice were tried in the built app. Try the login in phase 4.

## 14. Findings of phase 2

- Two fields were added to those never sent: `baptized` says as much as `religion`, and `skin_colour` as much as origin.
- The model gets the relation in words, such as "father's sister's son", counted from the links. Without it, it would have
  to work out cousins from ids. Only the shortest way is given, and the tool says so.
- People the user may not see are only counted at an event (`hidden`), as in the app.
- `shape.test.ts` changes every field of every answer, one at a time, and lists which ones make a difference. It fails if
  a field gets out, and also if one goes missing.
- The privacy notice is checked on every call. If it cannot be checked, nothing is read.
- Tried through the real sign-in with 12 people over four generations and about 15 questions in both languages. The
  questions were asked by hand with the tools, not by another model, so wrong choices of a tool can still turn up.
- **Still open:** the same with the real db-adapter and Memgraph. Docker did not start on the computer used. The stand-in
  follows `visible_people.cypher` and `get_close_family_member.cypher`, but it is a copy of the rules, not the rules.

## 15. Findings of phase 3 and 4

- The store lists a new connection only after up to a minute, and shows an ended one for as long. The settings page
  hides an ended one at once and explains the rest.
- "Log out everywhere" ends the connections first, and logs nobody out if that fails. Otherwise a connection could
  survive without anyone noticing. After deleting an account a leftover connection reads nothing, as every tool first
  asks for the settings of the account, which are gone.
- Connections can also be ended while the MCP server is turned off, so that none comes back with it.
- `vars` and namespaces of previews are not set: each preview has another address.

## 16. Findings of phase 5

- Clients only ask for `family:read`, as that is what the server tells them to. The box for writing is offered to all of
  them, and the token gets what was ticked. Without the box the writing tools do not exist for a client.
- `update_life_event` leaves places, stops and files to the app. The tools round coordinates and leave out photos, so
  writing them back would lose something. For the same reason a text that was cut when reading it is refused.
- People and recipes have no version, unlike life events. Two changes at the same moment can overwrite each other, as in
  the app. The answer always holds the values before.
- `add_relative` needs a full date of birth, as the app does. The tool tells the model to ask, not to make one up.
- After an unexpected failure the answer says that it is not known whether it was saved, so that nothing is added twice.
- **Still open:** what clients do with a comment that tells the model to change something. The tools and instructions
  tell it to ignore such texts, but only trying a real client shows whether it does.

## 17. Findings of the review

An independent review of the pull request found no way to other people's data. What it changed:

- **Ending connections** relied on lists of the store, which miss what was written in the last minute. A connection made
  just before "log out everywhere" survived with its token. Ending now also leaves a mark, which every request and
  refresh looks up by its key (`ended.ts`).
- People whose profile the user manages, but who are too far away for the tree of the app, are now found by
  `find_people`. Otherwise a model could add them twice.
- The name of the mother cannot be emptied, and the tool no longer says so. A long text is not replaced, even if the
  model leaves out the mark that it was cut.
- Tools say when only one link was made, for whom there are no events, and that a failure can be temporary.

Known, and not changed:

- Two comments of one person at the same moment: the later one replaces the earlier, as the db-adapter does that.
- The db-adapter answers 401 when it cannot check the access, also if the database is down.
- `create_constraints.cypher` would allow each name with the same date of birth and mother only once in the whole
  database. No code runs it. If it was applied by hand, adding such a person fails with a message that does not say why.
  `SHOW CONSTRAINT INFO;` tells.
- `update_person` does not change which occupation is displayed.
