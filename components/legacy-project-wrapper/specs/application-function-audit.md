---
name: Static application source admission
summary: Complete bounded membership, mixed HTML/script assets and isolated Python AST bodies.
kind: api
---
# Retained application function-audit admission

### Requirement: Preserve complete membership and bounded read custody

The maintained read-only checker SHALL preserve existing v1 JavaScript/TypeScript
packet compatibility. A separate v2 mixed-root packet SHALL declare the exact
TypeScript and parse5 versions. Every regular file recursively beneath each
reviewed source root SHALL appear exactly once, including HTML and CSS. Existing
safe paths, no symbolic/hard links,512KiB per file,1MiB packet,8MiB total source,
128 files,4096 directory entries,24 directory depth and final packet/catalog/
membership/content read fences SHALL remain. Invalid UTF-8 and unsupported kinds
or kind/extension mismatches SHALL refuse. No application source SHALL execute;
external scripts and resource URLs SHALL never load.

#### Scenario: A declared member is omitted or changes during inspection

- **WHEN** packet membership, an admitted byte identity or a final read differs
- **THEN** the complete slice refuses without importing application code
- **AND** unsupported content stays visible rather than being filtered out

### Requirement: Distinguish mixed-root evidence without inventing zero code

V2 entries SHALL discriminate script, HTML and opaque CSS assets. Script entries
retain source/embedded-inline counts and the existing literal-template scope.
Opaque CSS entries SHALL carry only their hash and explicit not-analyzed status;
they SHALL NOT acquire zero executable-body counts or prove non-executability.
The result SHALL expose opaque counts and false executable-content proof, and
SHALL leave repository-wide, semantic-duplication and behavioral acceptance false.
Unknown asset formats SHALL refuse rather than disappear from membership.

HTML SHALL use parse5's HTML tree with scripting enabled and source locations,
refusing parse errors, foreign namespaces and unmodeled active-document boundaries
(base, iframe/srcdoc, object, embed, noscript, meta refresh and script URL schemes).
Entity-decoded on* attributes SHALL be parsed as JavaScript handler bodies; nested
function bodies and the handler count SHALL be reported separately. Classic and
module inline scripts SHALL parse through the same TypeScript syntax census.
External script tags SHALL have separate classic/module counts and never load;
nonempty fallback bodies, unknown script types and missing closing script tags
SHALL refuse. Template content SHALL be inspected as potential inert declarations,
not silently omitted or claimed executed. Dynamic server-template markers SHALL
refuse. Generated/runtime behavior and stylesheet/resource execution remain
explicitly unproved. HTML traversal SHALL bound nodes to200000,depth256 and scripts
to32 per document; source byte bounds apply before parsing.

Authored HTML counts SHALL bind inline bodies/scripts, external scripts, module
scripts, event handlers and nested handler bodies. Changed/rehashed counts,
omitted assets and late changes SHALL refuse. HTML function counts are syntax
inventory, not complete reachable code, browser behavior or authorization proof.

#### Scenario: A complete public source root contains HTML, CSS and modules

- **WHEN** all files have matching typed entries, bytes and syntax counts
- **THEN** the slice may be admitted with opaque assets and external/runtime coverage limits visible
- **AND** no hash-only asset is reported as proven zero executable content

#### Scenario: HTML or asset changes during checking

- **WHEN** inline/handler counts drift, an asset is omitted or an earlier file changes
- **THEN** admission refuses without evaluating content or overwriting owner files


### Requirement: Admit explicit Python AST bodies without executing target source

A separate v3 packet SHALL preserve v1/v2 semantics and add Python entries with
kind python and authored sourceBodies, under the same complete root membership,
file hashes, byte/path/link bounds and final source/packet/catalog read fences.
Python SHALL NOT be treated as opaque or moved outside the source root to pass.
The packet SHALL bind CPython AST version3.15.2 exactly. The isolated/no-site worker
SHALL receive already-admitted source bytes as base64 in bounded stdin JSON, not open/import/execute it,
and return strict bounded data with parser version and source SHA256. A trusted
absolute AVIATION_AUDIT_PYTHON selection is allowed for CI; the default tool is
python3.15. Neither selection permits shell arguments or a fallback parser.

The worker SHALL count FunctionDef, AsyncFunctionDef and Lambda, including nested
functions, methods, decorators/default/annotation lambdas. Class/module bodies,
comprehension code objects and strings/embedded/dynamic execution remain unproved.
AST parsing SHALL NOT be claimed to establish executable validity, scoping,
semantic duplication or behavior. Locations SHALL identify one-based lines/UTF8
byte columns. The runtime parser is exact, not a best-effort older grammar claim.

Source remains512KiB/file and8MiB total, including BOM bytes. Only UTF8 (including
a UTF8 BOM) and UTF8 encoding declarations are admitted for Python. Worker input SHALL be at most6*512KiB+1024,
AST traversal at most200000 nodes/depth256, output at most512KiB and1024 explicit
functions with names at most256 UTF8 bytes. Source/version/protocol/count mismatches,
unsupported syntax, excess bounds and unavailable/signaled/timed-out tools SHALL
refuse with fixed diagnostics and no source text. Request a2s SIGKILL timeout;
this does not prove arbitrary kernel/descendant settlement. The worker gets only
a minimal environment and never evaluates imports, decorators or other source.

#### Scenario: A Python implementation contains top-level side effects

- **WHEN** the static packet checks matching source with imports/calls/decorators
- **THEN** only its AST and explicit function bodies are inventoried without effects
- **AND** matching parser/source identities and final read fences are still required

#### Scenario: A Python body or earlier input changes

- **WHEN** authored counts, parser/source identity, membership or an earlier file drifts
- **THEN** complete admission refuses without executing the source or rewriting it

### Requirement: Preserve packet admission inside the retained workspace

The CLI SHALL root packet containment and the application catalog in the retained
implementation directory and use scripts/application-function-audit.json as its
canonical authored packet. Explicit --packet selections SHALL remain inside that
same boundary. All packet/source/link/byte/membership/final-read guards remain.
It SHALL NOT depend on documentation outside the copied retained source or fall
back to another checkout when the selected packet is missing. Programmatic fixture
roots remain explicit inputs and do not change the CLI's containment contract.

#### Scenario: The retained lifecycle copies only its declared source tree

- **WHEN** the actual CLI runs in that disposable source without ancestor documentation
- **THEN** its canonical packet and complete application catalog are available there
- **AND** a missing packet refuses rather than consulting an unrelated checkout
