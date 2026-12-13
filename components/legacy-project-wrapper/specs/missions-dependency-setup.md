---
name: Missions public dependency setup
summary: Strict public resolution, bounded phases and offline reuse in Missions CI.
kind: api
---
# Missions public dependency setup

Owner: [#719](https://github.com/jordanhubbard/Aviation/issues/719).
Realization is the retained Missions Leiningen project and its monorepo CI job.
This private build/qualification contract adds no HTTP/MCP or runtime API.

## Requirement: Explicit public repository policy

Missions dependency and plugin resolution SHALL select the official HTTPS Central endpoint
https://repo.maven.apache.org/maven2/, disable snapshots there and fail checksum
errors. Preserve exact dependency/plugin versions and inherited Clojars. Do not
add a mirror fallback, insecure checksum mode or automatic test retry.

### Scenario: A fresh public closure

With an isolated empty Maven repository and verified Leiningen, an offline
dependency check SHALL refuse missing artifacts. Online resolution SHALL then
complete within its ten-minute phase budget, and a separate one-minute offline
dependency check SHALL succeed before backend tests execute.

## Requirement: Reuse public dependencies only

The Missions CI job SHALL use the maintained public Maven-cache pattern. Key it
by the Missions project, the shared Java and Leiningen setup action, and the
export helper. Both workflows SHALL use that action so edits outside the
dependency setup leave the key stable. Exclude failed-download markers. Cache only the
Maven repository, not settings, tokens, private identity builds, qualification
homes or application databases. Pull requests consume caches read-only; successful
protected-main jobs may publish the public dependency cache. Report actual cache
status without credentials.

### Scenario: A later CI run reuses its closure

After restoring an exact cache key, proceed directly to offline reuse and run
every Missions backend test. On a miss, run the bounded online resolution
phase before offline reuse. An offline refusal SHALL fail the job before testing.

## Requirement: Separate bounded setup and test phases

Close stdin for resolution, offline reuse and tests. Bound the test phase to ten
minutes, with offline dependency mode; preserve all individual test/probe bounds
and complete coverage. Bound the job to twenty-five minutes, including tooling
and cache work. Failures SHALL identify their phase and remain visible; do not
continue into tests after failed setup or relax deadlines to admit a refusal.

### Scenario: Upstream artifact refusal

A dependency transfer or checksum failure SHALL fail resolution before backend
tests. Retain the original failure and distinguish it from an observed backend
assertion. Cold-cache, offline and actual-test evidence remain distinct from
native Component or production delivery acceptance.

## Requirement: Isolated namespace bootstrap before fixtures

Set LEIN_OFFLINE before project loading in offline phases; the later -o alias alone does not prevent plugin bootstrap downloads. The maintained private test wrapper accepts --repository, --deadline-seconds (1..590), optional --scratch-parent and literal child argv after --. It closes stdin, supplies an owned Java home/tmp/Lein profile and synthetic startup data paths, and prepends an owned npm shim that accepts only the existing DATABASE_URL lookup and returns unavailable. No normal credential environment or E2E activation is inherited. Preserve production guards and existing per-test storage/database fixtures. Maven inputs are reused, never deleted.

The fixed local stdout record aviation/missions-backend-test@1 reports raw child pid/code/signal, timeout/stop/escalation/spawn flags, observed group absence, bootstrap call counts, exitCode and scratchRemoved. Do not echo argv, credential values or environments. Unexpected bootstrap calls, unknown/surviving/signalled children and cleanup failure cannot become success. A ten-minute outer test phase reserves cleanup headroom around590 seconds of child work. This is a private POSIX CI adapter, not a public service or portable E2E cleanup oracle.

### Scenario: Namespace initialization precedes fixtures

Execute the full actual backend suite through the same wrapper locally and in CI. Verify the owned unavailable bootstrap was used, then preserve all existing per-test assertions. Qualify successful isolation, nonzero child exit, unexpected bootstrap requests and timeout with real synthetic processes before full execution.

The test JVM uses a fixed2GiB heap cap and owned Java user/tmp properties; arbitrary caller JAVA_TOOL_OPTIONS are not inherited. A retained-scratch failure reports only its generated scratch token and a failed result; it never authorizes cleanup of another process group.

## Requirement: Private public-cache transfer into image builds

The deployment-image workflow SHALL reuse the same protected-main public Maven
cache boundary and dependency setup action as the backend job. Preserve verified
Leiningen/Java selection, the ten-minute
cold resolution phase and separate one-minute offline reuse check. Pull requests
consume caches read-only; cache admission is never backend or image acceptance.

The wrapper-owned private CLI `deploy/export_missions_maven.py --repository PATH
--destination PATH` exports an explicitly selected public Maven repository to a
new isolated build context. It is local build-only: no HTTP/MCP, credential,
normal-service, provider, KVS or public gateway exposure is added. Admit regular
release JAR/POM files only when their Maven origin tags name Central/Clojars and
an adjacent SHA1 matches the observed bytes. These cache tags are not proof of a
hostile cache's remote provenance; retain the existing protected-main cache trust
boundary and strict upstream resolution. Skip snapshots and private/local-build
origins. Exclude settings, identities, application data and failed-download
markers. Refuse symlinks, malformed paths, changed/oversized inputs, checksum
failures and an empty public closure. Bound traversal to16384 entries, each
artifact to64MiB and total artifact bytes to1GiB. Do not mutate the source cache
or merge/replace an existing destination.

The context contains `repository/` with admitted bytes, their SHA1 sidecars and
sanitized origin tags, plus a public relative-path/SHA256 artifact manifest.
Emit one fixed `aviation/public-maven-export@1` stdout record with ok, artifact
count and byte count on success, or a fixed reason on refusal; never emit input
paths, environment or file contents on errors. CLI refusal exits nonzero.

Image builds MAY select that context through the named `public-maven` Docker
boundary. Without a supplied context, its empty default preserves ordinary
cold-source resolution. Before compilation, the actual image JVM SHALL prove
its restored/resolved closure works offline; AOT/uberjar compilation SHALL then
remain offline. No cache hit permits skipped tests or relaxed repository policy.
Only the uberjar enters the final runtime image; the Maven repository remains
build-only. Preserve independent actual image and hosted-Java17 acceptance.

### Scenario: A public context is reused in an isolated build

Export an isolated actual freshly resolved closure, preserve source identities,
then use it through the actual named Docker context. Prove full image-JVM offline
dependency reuse and AOT packaging, and run the resulting application through
isolated acceptance. Synthetic controls SHALL reject corruption, symlinks,
private-only inputs, missing checksums, bounds and existing destinations while
preserving all original inputs. A cold image path and supplied-context path
remain distinct evidence; no generic cache success establishes either one.

### Scenario: Image build deadline actually terminates its child

Keep the timeout utility under a shell that waits for its result and explicitly
returns that result. A direct timeout utility in an optimized namespace-init
position cannot establish the intended deadline. Qualify the actual Dockerfile
RUN shape with a harmless finite TERM-ignoring child: the deadline must produce
an unsuccessful build within deadline/grace headroom, retaining the forced child
result. Preserve a preceding RUN-shape refusal; a Docker CLI observation timeout
or an eventually successful child is not deadline acceptance. Real dependency,
offline and AOT phases keep their authored600/60/600 second budgets and5 second
kill grace. No timing threshold is enlarged to admit the refused shape.
