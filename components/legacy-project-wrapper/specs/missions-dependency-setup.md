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
by the actual Missions project and workflow, covering declared versions, verified
Leiningen and Java selection. Exclude failed-download markers. Cache only the
Maven repository, not settings, tokens, private identity builds, qualification
homes or application databases. Pull requests consume caches read-only; successful
protected-main jobs may publish the public dependency cache. Report actual cache
status without credentials.

### Scenario: A later CI run reuses its closure

After restoring a matching cache, prove offline reuse and run every Missions
backend test. Cache hits and unchanged source SHALL NOT substitute for real test
results or excuse a setup failure.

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
