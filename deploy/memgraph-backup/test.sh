#!/bin/bash
# Backs up and restores a real Memgraph with compose.yaml. For CI: it needs an empty /data/memgraph.
set -euo pipefail
cd "$(dirname "$0")/../.."

export MEMGRAPH_USER=ci MEMGRAPH_PASSWORD=ci-password CLOUDFLARE_ACCOUNT_ID=unused
export BACKUP_ACCESS_KEY_ID=ci-key BACKUP_SECRET_ACCESS_KEY=ci-secret BACKUP_BUCKET=backups

dc() { docker compose -f compose.yaml -f deploy/memgraph-backup/compose.ci.yaml "$@"; }
cypher() { dc exec -T memgraph mgconsole --username ci --password ci-password --output-format csv <<<"$1"; }
backup() { dc run --rm -T memgraph-backup "$@"; }
fail() { echo "FAILED: $*" >&2; exit 1; }
show_logs() {
	local code=$?
	[ "$code" -eq 0 ] || dc logs --tail 40 memgraph db-adapter s3
	exit "$code"
}
trap show_logs EXIT

[ -z "$(ls -A /data/memgraph/lib/memgraph)" ] || fail "/data/memgraph is in use"

dc build db-adapter memgraph-backup
dc up -d --wait memgraph db-adapter s3

echo "--- no snapshot yet: the backup must fail"
if backup once; then fail "a backup without a snapshot succeeded"; fi

echo "--- data with a gap in the ids"
cypher "CREATE (:Person {name: 'removed'});"
cypher "CREATE (a:Person {name: 'Anna'})-[:Parent {note: 'kept'}]->(b:Person {name: 'Béla'});"
cypher "MATCH (p:Person {name: 'removed'}) DELETE p;"
state="MATCH (a:Person)-[r:Parent]->(b:Person) RETURN id(a), a.name, r.note, id(b), b.name;"
before=$(cypher "$state")
echo "$before"
grep -q Anna <<<"$before" || fail "the test data is missing"
cypher "CREATE SNAPSHOT;"

echo "--- back up twice, only one copy may be stored"
backup once
backup once
week=$(date -u +%G-W%V)
[ "$(backup list | tr -d '\r')" = "$week" ] || fail "expected only $week"

echo "--- a restore must refuse while Memgraph runs"
if dc run --rm -T memgraph-restore "$week"; then fail "restored over a running database"; fi

echo "--- change the data, then restore"
cypher "MATCH (p:Person) DETACH DELETE p;"
dc stop db-adapter memgraph
dc run --rm -T memgraph-restore "$week"
dc up -d --wait memgraph db-adapter
after=$(cypher "$state")
echo "$after"
[ "$before" = "$after" ] || fail "the restored data differs"

echo "PASSED"
