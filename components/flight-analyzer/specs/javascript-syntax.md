---
name: Analyzer JavaScript syntax qualification
summary: Explicit grammar and selected-carrier controls without target evaluation.
kind: api
---
# Analyzer JavaScript syntax qualification

Owner: Flight Track Analyzer, #640 under #442. This private host qualification
interface is implemented by scripts/qualify_node_syntax.py in the retained
implementation. It adds no HTTP/MCP operation, listener or runtime service API.

### Requirement: Select grammar explicitly and qualify the actual carrier

The Analyzer build SHALL select module stdin grammar for every selected static
JavaScript input, consistent with its HTML module entry and imports/exports. The
private qualifier accepts --node, required --grammar (module or commonjs), and
one to128 source paths. It SHALL NOT infer runtime grammar from an ambiguous .js
name or change an application package type to pass. Unknown grammar or missing
tools SHALL be unavailable, never successful syntax qualification.

The selected carrier SHALL pass a valid throwing probe without executing it,
reject an invalid declaration prefixed to each actual source with exit1 and a
SyntaxError, then accept the unchanged actual source with exit0/empty output.
The valid probe contains the selected grammar's export form and CommonJS adds a
top-level return that module grammar must reject. Spawn errors,
signals, unexpected outputs/statuses and control failures SHALL refuse. A
synthetic always-success carrier SHALL fail the invalid control. Successful
qualification establishes syntax only, not imports, execution or behavior.

#### Scenario: A selected parser incorrectly reports success for invalid input

- **WHEN** a carrier accepts the valid probe and also accepts invalid actual source
- **THEN** qualification refuses before admitting that source
- **AND** missing Node cannot become a successful skipped syntax stage

### Requirement: Bound and bind each private qualification input and process

Each owned direct child SHALL have a ten-second requested deadline and at most
4096 combined output bytes. Qualification SHALL actively drain bounded stdout
and stderr without echoing source/diagnostics, strip ambient Node preload options,
and request kill/wait on failure or timeout. Unsettled cleanup remains unavailable.
These are direct-child and per-probe bounds, not whole-command, hard-kernel or
arbitrary descendant guarantees. Target programs SHALL NOT be evaluated.

Source files SHALL be regular, single-link UTF8 inputs of at most512KiB each and
8MiB in aggregate; source symlinks refuse. The resolved executable is bound by
selected metadata and SHA256 with a512MiB read cap. Record selected version,
grammar and source SHA256 values, and recheck the selected carrier/source bytes
and metadata after probes. Source selectors must still resolve to their selected
files. Sequential observations are not atomic, continuous or
transitive custody. Unknown or changing inputs SHALL refuse.

#### Scenario: A carrier hangs, floods output or selected source changes

- **WHEN** a deadline/output/input bound or final identity check fails
- **THEN** the result is refused or unavailable with a fixed code
- **AND** no source payload or unqualified success is emitted

### Requirement: Keep CLI outcomes and historical caller claims distinct

Qualification stdout SHALL be one aviation/node-syntax-qualification@1 JSON
result. A qualified result includes grammar, resolved carrier/version/SHA256,
selected source paths/SHA256, sourceExecuted false and scope limitations. Failure
includes status refused or unavailable and a fixed code; qualification exits
nonzero. Successful --help remains documentation, not qualification evidence.

The maintained caller inventory SHALL retain the Analyzer's module context,
the pinned CommonJS promotion baseline and framework-owned guidance disposition.
Preserve historical bytes and uncertain claims without replaying private logged
commands or silently editing copied authority. TypeScript AST source census is
separate from Node runtime grammar. Broader/dynamic and historical claims remain
unproved until their own inventory and authority gates are admitted.

#### Scenario: A historical command has implicit grammar or unknown provenance

- **WHEN** its current context is documented during the caller inventory
- **THEN** the old outcome remains historical rather than retroactively qualified
- **AND** current Analyzer controls do not claim whole-repository or upstream closure
