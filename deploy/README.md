# Server

`compose.yaml` runs Memgraph, Memgraph Lab, the db-adapter and the weekly backup.
The web app itself runs on Cloudflare and reaches the db-adapter through a Cloudflare tunnel,
which is not part of this stack.

## Set up

1. **Folders.** Memgraph runs as user 1000 and keeps its data in `/data/memgraph`:

   ```bash
   sudo mkdir -p /data/memgraph/lib/memgraph /data/memgraph/log/memgraph /data/memgraph/etc
   sudo chown -R 1000:1000 /data/memgraph
   ```

2. **Tunnel.** In Cloudflare Zero Trust, in this order:
   1. Access > Service credentials: create a service token. The app sends it as `CF_ACCESS_CLIENT_ID` and
      `CF_ACCESS_CLIENT_SECRET`.
   2. Access > Applications: add the db-adapter's hostname with one policy, action **Service Auth**, that token.
   3. Networks > Tunnels: add the hostname to the server's tunnel. Route it to `http://localhost:5237` if
      `cloudflared` runs on the server itself or with host networking. If it runs in a normal container, connect
      that container to this stack's network and use `http://db-adapter:5237`.

   The db-adapter believes whatever user id it is sent. Without the Access application anyone could read and
   change every family, so create that before the route.

3. **Backup bucket.** Create a private bucket, then an R2 API token with Object Read & Write for that bucket only:

   ```bash
   npx wrangler r2 bucket create generations-heritage-backups
   ```

4. **Start.**

   In OMV: Services > Compose > Files > Add. Paste `compose.yaml` into File and the filled in `.env.example` into
   Environment, save, then press Up. The repository is not needed on the server.

   Without OMV: put both next to each other as `compose.yaml` and `.env`, then run `docker compose up -d`.

### Updating to the version with health records

1. Update the db-adapter before the app: merging deploys the app at once, while the server has to pull the new
   adapter image. Run the image of the pull request first (`IMAGE_TAG=pr<number>`), merge, then go back to `latest`.
   The old adapter ignores the kind of a parent link, so adoptive parents entered in between would be lost as such.
2. The profile no longer has allergies, medications and medical conditions. If any were stored, remove them, as they
   do not follow the visibility of health records. In Memgraph Lab:

   ```cypher
   MATCH (p) WHERE p:Person OR p:DeletedPerson REMOVE p.allergies, p.medications, p.medical_conditions;
   ```

### Coming from on-disk mode

An older `compose.yaml` used `ON_DISK_TRANSACTIONAL`, where new people could replace existing ones after a restart.
The database now starts empty in `/data/memgraph/lib/memgraph/in-memory`. The old files stay next to it, but their
content is not carried over.

## Connecting AI apps (MCP)

The web app has an MCP server at `/mcp`, so that people can ask Claude about their family. It runs on Cloudflare with
the rest of the app, and nothing on this server changes for it. It stays off until its store exists.

**Turning it on**, from `apps/app`:

1. Read the section "Connecting AI apps" of the privacy notice. Everyone had to accept the changed notice when this
   version was deployed, also with the MCP server turned off.
2. Create the store:

   ```bash
   npx wrangler kv namespace create OAUTH_KV
   ```

3. Add it to `kv_namespaces` under `env.production` in `wrangler.jsonc`, with the id the command printed:

   ```jsonc
   { "id": "<id>", "binding": "OAUTH_KV" }
   ```

   `APP_ORIGIN` there has to be the address people use, without a slash at the end. Remove `compatibility_flags` from
   `env.production` too, so that `global_fetch_strictly_public` from the top applies. Without it Claude cannot say who
   it is.
4. In the Cloudflare dashboard, under Security > WAF > Rate limiting rules, limit `/mcp` and paths starting with
   `/oauth/` by IP address. Many people share the addresses of Claude, so start generously, such as 50 requests in 10
   seconds for each address. The free plan has one such rule, and 10 seconds is its only period.
5. Deploy, then check:
   - The family tree still loads, as the flag changes how the app reaches the db-adapter. If it does not, put
     `"compatibility_flags": ["nodejs_compat"]` back into `env.production` and deploy. Then only apps that register
     can connect, see below.
   - `https://<address>/.well-known/oauth-authorization-server` answers with JSON. If Cloudflare shows a challenge
     instead, make an exception from bot protection for `/mcp`, `/oauth/*` and `/.well-known/*`.
   - Connecting from Claude works: Settings > Connectors > Add custom connector, with `https://<address>/mcp`.

**Apps that register themselves:** Claude does not need this, some other apps do. Set `MCP_OPEN_REGISTRATION` to
`"true"` in the `vars` to allow it. Anyone on the internet can then write to the store, and the free plan of Cloudflare
allows 1,000 writes a day for the whole account, logins included.

**Turning it off:** set `MCP_ENABLED` to `"false"` and deploy. Connections made before work again when it is turned
back on, unless they are ended too.

**Ending every connection:** delete the keys of the `OAUTH_KV` namespace. Everyone has to connect again. It can take a
minute until the last one stops working.

Previews keep it off, as each has another address.

## Backup

Memgraph writes a full snapshot every day. `memgraph-backup` copies the newest one to R2 once per ISO week, so a
backup is at most about a day older than its upload. It checks every hour, so a week is not missed because the
server was off for a while. The last 26 weeks are kept, and older ones are removed only after a new upload.

A new server has no snapshot for the first day, until then the log says so. The container turns `unhealthy` when
the backup of the current week cannot be confirmed.

Photos and videos are not included, they are already in R2.

```bash
docker logs memgraph-backup
docker exec memgraph-backup sh /backup.sh list
```

## Restore

This needs a terminal, in the folder where the compose file is. With the OMV plugin that is a folder named after
the stack, and the files are called after it too, so add `-f <name>.yml --env-file <name>.env` after `docker compose`.

This replaces the whole database. The replaced data is kept in a `in-memory.before-restore-…` folder.

```bash
docker compose stop db-adapter memgraph
docker compose run --rm memgraph-restore 2026-W52
docker compose up -d
```

People registered after the backup was made lose their ids to whoever registers next, so clear the `GH_SESSIONS`
and `OAUTH_KV` KV namespaces after a restore, or their sessions and connected apps would open someone else's account.

The ids of people stay the same, which matters because the photos are stored under them. That is also why the
backup is a snapshot: importing a `DUMP DATABASE` export gives everyone a new id.
