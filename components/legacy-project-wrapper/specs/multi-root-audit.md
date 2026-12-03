---
name: Complete declared application source roots
summary: Disjoint directory and file selectors with opaque executable contracts.
kind: api
---
# Complete declared application source boundaries

### Requirement: Admit explicit disjoint roots without dropping known source

The application audit SHALL support a v4 packet with the same exact TypeScript,
HTML and Python parser identities and v1/v2/v3 compatibility. Each reviewed v4 app
SHALL name one to16 explicit roots, each with path and kind directory or file.
Paths remain app-relative under existing no-link/path rules. Duplicate or nested
selectors SHALL refuse before source analysis; a file selector SHALL name an
ordinary file and a directory selector SHALL name a directory. No glob, implicit
exclusion, source relocation or arbitrary file discovery SHALL be introduced.

Every ordinary file recursively beneath each directory and every explicit file
SHALL appear exactly once in the authored files list. The existing128-file,
4096-directory-entry and24-directory-depth bounds SHALL apply across all roots
of each app, not restart per root. Preserve512KiB per file,1MiB packet and8MiB
aggregate source limits, strict UTF8, complete hash/count admission and final
packet/catalog/source/membership read fences. A late added/removed file, changed
root type or changed earlier source SHALL refuse. Results SHALL report the exact
declared selectors, without claiming all possible runtime entries were discovered.

#### Scenario: Explicit selectors overlap or leave a member unlisted

- **WHEN** a directory/file selector overlaps another or an ordinary member is omitted
- **THEN** admission refuses within the shared per-application bounds
- **AND** no source is relocated or silently excluded to obtain success

### Requirement: Keep opaque executable contracts visible and unproved

V4 SHALL add kind opaque-contract only for .sql, .graphql, .yaml and .yml, with
exact hash and analysis not-analyzed. Reject extra fields and invented function
counts. Report opaque contracts separately from opaque CSS assets; SQL can execute
and GraphQL/OpenAPI can drive generated behavior, so no zero-body, syntax-valid,
non-executable, semantic-duplication or behavioral proof SHALL be inferred. The
checker SHALL never execute SQL, load schemas, resolve YAML tags/references,
fetch external scripts/resources or import target application code. Other formats
remain refused; this is membership/byte evidence for these contracts only.

#### Scenario: Accident Tracker has independent server and browser trees

- **WHEN** backend/src, frontend/src and frontend/index.html are explicitly named
- **THEN** every member, including source-local tests and Python/SQL/GraphQL/YAML,
  must have an exact typed entry and valid bounded admission
- **AND** the two external HTML scripts remain counted but unloaded, opaque
  contracts stay unanalyzed and runtime/API/database/browser acceptance stays open

#### Scenario: A second root changes while a first root is inspected

- **WHEN** final membership, file identity/hash or root kind differs
- **THEN** admission refuses without rewriting source or executing the application
