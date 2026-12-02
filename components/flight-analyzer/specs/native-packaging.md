---
name: Native Analyzer public SDK packaging
summary: Workspace-owned staging, closed relocatable artifacts and bounded cleanup qualification.
kind: qualification
---
# Native Analyzer public SDK packaging

### Requirement: Keep package staging within the retained workspace

Native Analyzer packaging SHALL allocate a unique owned stage under the physical
retained implementation workspace's `_build` directory and pass a workspace-relative
target to the pinned pnpm hoisted/legacy/production deployment. Preserve the locked
dependency closure, pure-JavaScript and internal-link artifact checks, public URL
metadata and committed source revision. Do not stage pnpm output through an upward
path into the authored Component catalog. No credential identity belongs in this
public artifact.

#### Scenario: The actual bin-bearing SDK closure is packaged and relocated

- **WHEN** the actual native script packages the locked explanation dependency closure
- **THEN** the intended runtime archive contains the expected public metadata and revision
- **AND** its bin links resolve strictly inside the artifact and no native addon is included
- **AND** the relocated runtime imports successfully without provider or target effects
- **AND** no generated mirror or dangling link remains in the authored catalog

### Requirement: Clean only the stage owned by the invocation

Preserve the existing clean-source gate and unique-stage cleanup on successful
exit, package failure and process-group termination. Cleanup SHALL remove only the
created stage, preserving unrelated files and directories. Keep the ordinary
catalog link refusal intact; do not add broad exclusions or delete unknown output.

#### Scenario: A package invocation completes, fails or receives termination

- **WHEN** the actual script runs in an isolated nested Git/workspace fixture
- **THEN** actual pinned pnpm proves the successful packaging boundary
- **AND** injected package failure and process-group termination remove the owned stage
- **AND** unrelated sentinel contents and metadata remain unchanged in all three build roots
- **AND** qualification replaces SSH with a local sink rather than reaching any target

The preceding root-stage/absolute-target behavior must fail the same catalog-residue
regression. Synthetic failure fixtures only qualify cleanup; they do not replace
the actual public dependency packaging and relocation evidence. Original native
Component acceptance, deployed runtime and provider behavior remain separate.

### Requirement: Admit cold public dependency metadata without user credentials

The packaging fixture SHALL isolate effective npm/pnpm user and global
configuration, home and metadata cache. Allow only the official public npm
registry for package resolution, with finite command/fetch deadlines and no
automatic fetch retries. Do not assume an earlier frozen install populated the
metadata needed by the existing pinned legacy deploy command. Preserve frozen
workspace inputs, and assert the workspace lockfile identity remains unchanged
through success, failure and termination. Actual artifact closure and relocation
checks remain mandatory; a frozen workspace install alone does not establish
version-for-version identity of legacy resolution.

#### Scenario: A fresh CI runner has package contents but no registry metadata

- **WHEN** the real packager qualifies against an initially empty private metadata cache
- **THEN** bounded public dependency resolution may obtain its required metadata
- **AND** operator authentication/configuration and real target/provider effects remain excluded
- **AND** network/setup failures fail visibly without retries or skipped assertions
- **AND** all artifact, source-lock identity, preceding-residue and owned-cleanup controls remain required

A command deadline SHALL terminate the invocation's owned process group and reap
its direct launcher with bounded TERM/grace/KILL cleanup, while retaining timeout as a failure even
when a TERM handler exits0. A synthetic timed-out parent/descendant control SHALL
prove both ordinary and TERM-ignoring redirected descendants stop executing, even
when their launcher exits and closes its pipes. Killing only the direct deploy
shell is insufficient; do not claim to reap non-child orphans awaiting the OS.
