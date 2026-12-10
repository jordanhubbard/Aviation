# Aviation Chat context-file selection

### Requirement: Read only bounded selected context through held directories

The optional context reader SHALL preserve the configured APPS_ROOT or cwd/apps
selection and CLAUDE.md-before-AI_CONTEXT.md priority. Non-path app identities retain
empty context without filesystem access. A configured root alias may resolve once
at selection; app-directory/file symlinks SHALL NOT be followed. A held root and
app directory plus descriptor-relative O_NOFOLLOW opens SHALL confine descendants.
Selected files SHALL be regular, single-link, at most65536 bytes and strict UTF-8.
Reads SHALL retain at most65537 bytes and refuse growth/shrink/identity/stamp change.
Root/app/file bindings SHALL be rechecked before publication; close every descriptor.
These are per-operation observations, not arbitrary concurrent-writer isolation.

Confirmed ENOENT root/app/primary/fallback absence is optional empty context; empty
primary files keep priority. Any other failure, unsafe type/link, encoding error,
missing capability or oversized/changed file SHALL refuse without trying a lower-
priority source. Refusal SHALL become fixed500 JSON App context unavailable and a fixed context
diagnostic through the Chat request path,
never silent missing context, private path/content/exception diagnostics or replay.

### Requirement: Keep helper execution and packaging explicit

A fixed local Python>=3.9 standard-library helper SHALL use isolated/no-site mode,
fixed argv without a shell and a minimal environment, never execute context text,
and publish only bounded loaded/missing/refused JSON. The Node adapter SHALL enforce
a2s timeout/SIGKILL request and512KiB cap per output stream and exact protocol shape/content-byte bounds;
spawn/protocol/timeout/capability failure is fixed refusal with no alternate reader.
Timeout requests do not prove arbitrary kernel/descendant settlement.
Build SHALL package the helper beside the emitted module; Docker SHALL declare
Python3. No global tool installation or general filesystem/RPC service is added.
Executable Python SHALL remain visibly pending in the JS/HTML/CSS-only source
packet until complete-language admission exists; it is not a zero-code opaque asset.

#### Scenario: A context path escapes or fails while being read

- **WHEN** an app/file is linked, oversized, changed, unreadable or invalid UTF-8
- **THEN** context selection refuses without fallback and the request gets fixed diagnostics
- **AND** no selected content is published until descriptor/file/path fences pass

#### Scenario: Context is absent or an empty primary file exists

- **WHEN** absence is confirmed, or a valid primary is empty
- **THEN** optional absence returns empty, while an empty primary prevents fallback
- **AND** genuine read failures are never represented as successful absence
