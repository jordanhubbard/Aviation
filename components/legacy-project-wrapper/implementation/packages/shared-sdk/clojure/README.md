# JVM explanation binding

`aviation.explanation/wrap-explanation` mounts the common explanation API in a Ring
application. Add this package's `src` to the application's source paths and place
the wrapper outside its JSON and session middleware. Run the JVM under the shared
Node broker supervisor, which assigns `AVIATION_EXPLAIN_BROKER_URL` to its child.

The binding owns transport only. It admits a literal loopback HTTP broker, checks
application and private-run response identities, disables proxies and redirects,
and bounds request/response bytes and total RPC time. Provider configuration,
queue/callback correlation, request state and browser UI remain in
`@aviation/ai-explainer`.

The SDK has its own Leiningen project. With Java 21, Node and the built common
broker available, run:

```sh
AVIATION_EXPLANATION_NODE_ENTRY=/absolute/path/to/ai-explainer/dist/run.js lein test
```

The tests launch a private real SDK broker with a minimal environment and synthetic
credentials. They cover queued results, follow-ups, result-token isolation, cleanup,
destination policy, foreign identities, redirects, size bounds and a stalled stream.
They never call a live model. The Common Aviation SDK workflow runs these tests.

Dependency setup uses Maven's [official Central HTTPS endpoint](https://maven.apache.org/guides/mini/guide-mirror-settings.html)
through the project-local named `central` repository, with snapshots disabled
and checksum failures refused. Exact dependency versions and inherited Clojars
remain in effect. This avoids relying on Leiningen's default Central hostname;
network/rate-limit failures still fail setup visibly. No global Maven settings or
retry loop is installed. Credential CI retains its explicit three-minute
`lein deps </dev/null` setup before the separately bounded probes (#693).

## Private credential resolve replies

`aviation.credentials/resolve-record` returns bounded raw JSON from the service
client. Decode it with the application's JSON library using keyword keys, then
call `validate-resolve-response` with the expected service and the requested
key vector. The validator returns the admitted data and throws a fixed error on
schema, service, revision, key-selection or found/value inconsistency. It does
not invoke the credential transport. Callers still choose value types and handle
unmanaged lookups and managed tombstones. The helper has no HTTP or MCP route.
