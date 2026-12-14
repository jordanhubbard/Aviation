---
name: Retained workspace build qualification
summary: Require actual complete declared build products and preserve precise lifecycle evidence scope.
kind: behavioral-contract
---
# Retained workspace build qualification (#778)

### Requirement: Build declared products rather than a successful help command

The retained wrapper owns build orchestration and its local lifecycle. A build
stage SHALL execute the actual declared build graph and observe its expected
products. Printing a target catalog, source inventory, test count or success
message SHALL NOT establish that application/package products were built.
Preserve a separately callable help/convenience interface. A strict whole-workspace
build cannot succeed by skipping unavailable tools, absent build scripts or failed
applications. Do not silently replace this requirement with a smaller subset.

Historical build/test/package/parity records remain unchanged and retain their
actual scopes. The current detected build command invokes the default Make goal;
its successful help output is legacy lifecycle evidence, not all-product proof.
A repaired default goal may retain that command spelling while changing its
owned realization to the declared strict build. Source changes require fresh
receipt/authority and build/test/package qualification; no hand-edited success
receipt or Standard/source-authority rebind is permitted.

#### Scenario: The build front door only prints available targets
- **WHEN** an invocation exits0 with only Make help or skips an expected product
- **THEN** it cannot satisfy strict build qualification, and the observed incomplete result is retained without an all-application success claim.

### Requirement: Discover and preserve the complete existing product graph

Use the existing deployment catalog, Dockerfiles, workspace/package graph and
actual package scripts as owning product inputs. Reuse existing image build,
public Missions Maven closure/export and native Analyzer build logic; do not
create a second service registry, dependency resolver or SDK materializer.

The current catalog contains eleven application image definitions after owner-directed School retirement (#792). Deployed
Analyzer uses its separate native runtime, so its image alternative does not
replace its declared native build. The full build covers all eleven existing
image products, the native Analyzer build and the declared retained workspace
package builds. Explicitly classify pure static/source-distributed products and
show their packaged witnesses rather than treating an echo command or an absent
build script as compiler evidence. Component-owned qualification candidates
outside retained authority keep their separate independent acceptance; identify
that boundary rather than silently migrating or retiring them.

Require exact complete catalog/workspace membership. Missing, extra, duplicate,
unknown or unresolved product declarations refuse planning/qualification. Selective
execution may be useful for diagnosis, but its report SHALL identify partial scope
and cannot satisfy the whole-workspace build. Read product outputs from their
actual build/package contracts, including custom frontend output directories.

#### Scenario: A matrix builds every image but omits the native runtime
- **GIVEN** successful exact-source image builds for all eleven catalog entries
- **WHEN** whole-workspace qualification is assessed
- **THEN** retain that real image evidence while keeping the native Analyzer and any unqualified retained package products pending; never replace them with the image alternative or an inventory count.

### Requirement: Preserve target and worker ownership

Honor the existing declared image platform/build contract and native build
requirements. Record actual worker, engine/compiler/interpreter and target
identities at their actual scopes. Missing required tools or incompatible target
support refuse before expensive execution instead of printing a skip-success.
Host/cross-build/container facts do not prove native Component or supported-platform
release acceptance. Toolchain/OS policy remains in its owning Flavor or retained
deployment realization, not duplicated as new portable Component behavior.

Use the configured authorized worker transport and task-owned source/output paths.
Respect current worker health, volumes, peak headroom and concurrency; do not
hardcode private worker names into repository authority. The qualification shall
not install/rebind the framework Standard, transfer source authority or fabricate
native approval grants. Never select a remote deployment host implicitly.

#### Scenario: A worker lacks a required compiler or build engine
- **WHEN** preflight cannot establish the declared target prerequisites
- **THEN** report the missing prerequisite and incomplete scope with a nonzero build outcome; do not substitute another product, silently weaken the platform requirement or use an unapproved worker.

### Requirement: Keep builds separate from deployment and normal credentials

Build qualification is a private local/CI operator interface. It may build and
inspect task-owned outputs but SHALL NOT publish registry artifacts, deploy/start
application services, contact pilots/providers, mutate normal databases/accounts,
select normal credential stores, invoke paid services or perform phone/RF actions.
Preserve the existing PR image matrix's no-push behavior. The hosted deployment
image matrix SHALL allow each build to restore the cache for its application.
Only non-PR runs on the default branch SHALL export those caches. Tags and
manual runs on other refs retain image publication and cache restoration.
Explicitly isolate
Docker credential configuration and honor the authorized local engine boundary;
no registry login or ambient deployment/credential helper is a prerequisite.

Use fresh task-owned reports/outputs and preserve earlier attempts. Refuse unsafe
output collisions and paths rather than overwriting evidence. No prune, broad
cleanup, source retirement, worker reboot or unrelated process/container deletion
is authorized by this build contract. Normal owned process completion remains
separate from product validation; interruption/timeout/startup failure cannot be
reported as a successful completed product.

#### Scenario: An operator requests build qualification
- **WHEN** the complete graph is built on an authorized worker
- **THEN** only declared build/inspection operations and owned output writes occur, with no registry publication, service deployment, normal credential use or cleanup of unrelated state.

### Requirement: Bind actual outputs to exact source and observed execution

Bind reports to the actual selected source identity, graph/build definitions,
commands, target and product identities. A Git label alone cannot establish that
a changed working tree was the build context. Reuse the existing retained lifecycle's
owned source snapshot and admission where applicable; refuse observed source drift.
Sequential observations are not atomic snapshots or continuous kernel custody.

Require successful producer completion plus actual nonempty expected products:
image IDs/platform/configuration and the compiled/package outputs declared by the
owning package/native build contracts. Preserve compiler/build logs and the exact
artifact observations. Do not infer a jar, executable, Python runtime/bytecode,
static bundle or declaration from another product's success. Expose cache reuse
truthfully; it does not establish fresh native regeneration or runtime acceptance.

A failed or missing producer/output keeps the whole report incomplete and returns
nonzero. Retain partial results and errors rather than dropping that product or
reusing a predecessor report under a new source identity. All-products success
requires every required current product; no automatic replay of uncertain external
publication/deployment actions is part of this interface.

#### Scenario: A producer succeeds but an expected artifact is absent
- **WHEN** the required product witness is missing, empty, stale or bound to different source
- **THEN** qualification refuses, retains the producer log and partial report, and leaves whole-workspace success unclaimed.

### Requirement: Reconcile local and hosted evidence without inventing coverage

The existing eleven-image hosted matrix is real build evidence when read back at
its exact head/run/attempt and complete job set. Preserve it separately from local
harness execution, native runtime/package products, behavioral tests and deployed
acceptance. Hosted green does not repair a help-only local command; a local receipt
also does not replace the hosted matrix or independent/protected delivery gates.

Document the supported private CLI/Make/CI interfaces and their errors/output
schemas at this owning boundary; do not register a public HTTP/MCP application API
for a local build driver. Verify that any shared helper refactor preserves current
deployment command behavior without executing a deployment in its tests.

The private `deploy/deploy.py:image_build_command` returns local Docker build
arguments without execution or authentication. Existing deployment builds use
its unchanged default platform, revision label, Dockerfile, Planner build metadata
and image tag. Strict qualification may explicitly select a task-owned local tag,
a sha256 source-content label and, for Missions only, an absolute unambiguous
public-Maven context. Invalid names, revisions, references, digests and contexts
refuse command planning. The future driver still owns source/output admission,
credential-isolated engine selection, actual producer execution and product checks;
command conformance alone cannot establish any image build or deployment.

#### Scenario: Existing hosted image builds already pass
- **WHEN** strict local lifecycle behavior is repaired
- **THEN** reuse those build definitions and preserve the exact-source hosted evidence rather than building a competing registry/resolver or treating a receipt's inventory count as executed build/test coverage.

### Requirement: Qualify the strict interface and preserve remaining gates

Use meaningful isolated tests for complete/partial graph coverage, unknown or
missing products, prerequisite refusal, actual output identity/absence/source drift,
producer failure/interruption, safe output/credential boundaries and no publish/
deploy/normal-state effects. Test guards with deliberate counterexamples; a test
that mirrors an echo-only producer does not establish an actual product build.
Synthetic process/engine tests qualify orchestration only. Actual complete builds
and artifact readback remain required separately on the declared worker/target.

Before delivery, admit current source/harness/authority/receipt and full applicable
regression/build/test/package evidence, exact-head hosted CI, independent review
and protected delivery/readback. Keep broad semantic/generated coverage, native
Component generation/acceptance, actual provider/phone/RF/deployed use and
#442/cutover/release requirements separate. No new all-product claim may be copied
from a predecessor's help-only receipt or a subset of successful products.

#### Scenario: Strict orchestration tests pass before real products exist
- **WHEN** only synthetic driver tests or a partial actual build has completed
- **THEN** report that scoped progress and leave complete product qualification, independent review and delivery open until their own evidence is admitted.

### Requirement: Read one complete private product graph before execution

The private deploy/build_graph.py command reads the existing deployment catalog
through deploy.py:load_build_catalog and the owning workspace discovery helpers.
Its aviation/build-product-graph@1 JSON is planning evidence only: it performs no
compiler, Docker, service, provider, authentication or deployment operation and
never reports build completion. The CLI accepts an optional implementation root;
invalid metadata returns nonzero with a stable refusal code.

Include every catalog image, every workspace package, every declared native
application build and the existing root Go build. The current graph has eleven
images, twenty-two workspace packages, native Analyzer and root Go: thirty-five
products. Preserve workspace dependency ordering. Missing/duplicate/unknown
members, cycles, unsafe output paths, unsupported build declarations and absent
source-distribution witnesses refuse. An image alternative cannot discharge the
native runtime product. Component-owned candidates outside retained source keep
their own gates.

Compiled package outputs come from their package declarations; browser bundle
outputs must be resolved from the actual owning Vite configuration during
execution, including ForeFlight's custom directory. Pure Python/source-asset
packages require actual packaged declared source witnesses, not an echo command.
Missions' internal frontend owns resources/public; its metadata must not
advertise an absent Node entry point.

The existing deployment load_manifest retains all its deployed-browser,
remote-E2E, catalog and gateway validations. The new build-only catalog reader
shares its catalog/gateway validation without claiming remote/deployed acceptance
or reading contracts outside an implementation-only snapshot. Workspace helper
path parameters preserve existing default callers and omit dependency-cache
traversal without changing source membership.

#### Scenario: Read an implementation-only graph
- **GIVEN** a complete retained implementation without an outer Git/deployment acceptance tree
- **WHEN** the private product graph is requested
- **THEN** it validates every build product without executing source or weakening the deployment CLI's existing checks; planning alone establishes no completed build.

#### Scenario: A source-only package advertises a missing output
- **WHEN** its declared source roots/entry are absent, unsafe or replaced by an echo-only success
- **THEN** graph admission refuses before expensive execution instead of crediting a nonexistent product.


### Requirement: Execute through one private strict front door

The default Make goal and make build SHALL invoke deploy/strict_build.py.
Explicit help remains available; the former developer convenience chain is
make build-dev and does not establish strict qualification. The private CLI
accepts an explicit root, fresh output directory, persistent cache directory
and revision label; outside Git the revision label is required. A Git label is
not the selected content identity. No public HTTP, gateway or MCP interface is
introduced by these local operator commands.

The driver SHALL capture bounded selected source without dependencies, generated
outputs, Git metadata, normal credential files or databases; refuse source links,
special files and unhydrated LFS pointers. Record the selection and content hashes.
Copy this selection separately for immutable image inputs and mutable compiler
work. Compare every selected source file before and after producers; sequential
observations do not establish atomic or continuous custody. Fresh output
reservations must preserve earlier reports on collision.

Build all package producers in dependency order using the exact pinned pnpm and
frozen lockfile. Resolve browser output directories using their owning Vite config,
observe actual declared compiled exports, and archive source-only distributions
explicitly as uncompiled source. Invoke the existing native Analyzer build and
observe bytecode separately from images. Build Go outputs explicitly. For images,
reuse image_build_command and verify local image IDs, target and content labels.
Resolve the public Missions Maven closure under an owned home, verify offline with
LEIN_OFFLINE set before launching Leiningen, and reuse the existing public exporter.

Run only local build/inspection commands with an allowlisted environment, isolated
Docker credentials and task-owned persistent public dependency caches. Preserve
cache contents and earlier attempts; no registry push, service start or deployment.
Record each producer's actual exit status and logs. Timeout terminates the owned
producer process group and remains incomplete. Success requires all graph members,
actual nonempty product witnesses and unchanged selected source. Behavioral test,
Component native approval, deployment and release gates remain distinct.

#### Scenario: A prior report or product failure exists
- **WHEN** the output path collides, a producer fails or times out, an artifact is absent, or selected source changes
- **THEN** refuse all-product success, preserve prior evidence and record only actual completed scope.


#### Scenario: An application package declares TypeScript types
- **WHEN** its package metadata advertises a declaration entry
- **THEN** its owning compiler configuration emits that declaration; strict qualification refuses a successful JavaScript-only build with the advertised types absent.


The private CLI also accepts AVIATION_BUILD_REVISION,
AVIATION_STRICT_BUILD_OUTPUT and AVIATION_STRICT_BUILD_CACHE as explicit operator
bindings, so a Git-free retained lifecycle source copy can use the same front
door without inferring a Git identity. A revision label still cannot establish
content custody. Python source distributions archive the complete admitted package
source, including modules and empty initializers, rather than only their entry
script; these archives are not wheel or native compilation claims. The isolated
compiler workspace provides its owned _build scratch parent even when the native
Analyzer environment is placed outside that workspace, and temporary compiler
files stay under the attempt's owned scratch directory. Allocate a short mode0700
/var/tmp parent for native Unix socket fixtures, record its ownership and free
space in the report, and retain it with the attempt. The report path must not
force those fixture socket names beyond the native pathname limit.


Native credential and packaging consumer tests require tracked source inspection.
The mutable compiler copy therefore gets its own real flattened Git repository
and source commit before dependency installation. Record this snapshot commit
separately from the authoring revision and source-content identity; it provides no
authoring, native acceptance or approval authority. Use an empty owned Git template
and hooks directory, disabled ambient configuration, no remotes and a local build
snapshot identity. Preserve original repository hooks and metadata; never copy
normal credentials, skip consumer tests or invent an authoring commit to satisfy
this fixture prerequisite.


#### Scenario: A timed-out launcher exits0 while a child ignores TERM
- **WHEN** the producer deadline expires and the launcher exits during the bounded TERM grace period
- **THEN** reserve its PID until the final owned process-group signal, signal TERM-ignoring descendants before reaping the launcher, and retain a nonzero incomplete build result even if the launcher exit status is0. A live descendant control uses a pidfd and recorded start identity for its own negative-test cleanup.

A signal error records its signal and errno and refuses settled completion; the
launcher exit status is still collected when possible. The Linux descendant
control observes bounded termination through its pidfd instead of assuming that
launcher exit or pipe EOF proves descendant completion.
