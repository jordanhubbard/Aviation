---
name: Template source visibility
summary: Isolated grammar observations with generated execution and context unproved.
kind: api
---
# Template source visibility

Owner: #652, under #442/#650. The initial grammar-only checkpoint did not admit
FlightSchool source. V7 admits complete declared membership with literal syntax
candidates while retaining pending template function coverage. Neither phase
establishes complete generated/executable or semantic/domain acceptance.

### Requirement: Parse exact bounded grammar without target execution

The read-only worker SHALL use CPython3.15.2, Jinja3.1.6 and MarkupSafe3.0.4,
with exactly the two checksum-bound wheels in the reviewed artifact lock. Wheels
are private parser dependencies, not application source. A separate explicit
preparer creates a new private canonical directory; it SHALL refuse collisions,
links, bad sizes/hashes, redirected responses and unsafe destination parents,
leaving partial evidence intact. No runtime download, global installation,
wheel extraction or native extension execution from either wheel is permitted. Zip imports SHALL
use MarkupSafe's pure Python implementation; missing/mismatched artifacts refuse.

The worker receives bounded base64 UTF-8 source in stdin, uses an Environment
without extensions or a loader and calls only its grammar parser. It SHALL NOT
load Flask/application context, resolve includes/inheritance/imports, compile or
render templates, call target helpers/filters, or execute target expressions.
The official [Jinja low-level API](https://jinja.palletsprojects.com/en/stable/api/)
is the reader authority; AST structure is distinct from generated execution.

Output SHALL bind raw source SHA-256 and parser versions. It SHALL inventory all
AST node kinds, macro/call/control forms, unresolved references, output expressions,
normalized TemplateData fragments and string constants. Jinja-normalized literal
text is not a byte-verbatim source slice. Ordinals and Jinja line numbers are
reader observations, not complete generated code locations. Literal fragments
remain distinct from dynamically composed output. Unknown executable fragments
SHALL never be promoted to zero functions or complete executable coverage.

Retain512KiB source, bounded canonical base64/JSON,200000 AST nodes/depth256,
4096 forms/fragments/expressions,2048 string constants and1024 references,
256-byte names/reference strings and1MiB output. Request a five-second SIGKILL
parser deadline in callers and retain timeout/signaled/protocol/mismatch refusals.
Input, output and post-parse node bounds do not establish a hard kernel memory
limit or arbitrary descendant settlement. Emit only fixed refusal categories.
Artifacts/source identities receive sequential before/after checks; these are
not an atomic filesystem snapshot or continuous custody.

#### Scenario: A template references application helpers or external templates

- **WHEN** the isolated grammar reader inventories its source
- **THEN** helpers, context, includes and inheritance remain unresolved and unevaluated
- **AND** exact parser/source bindings, bounds and fixed refusals remain required

### Requirement: Keep complete source membership and acceptance separate

The complete declared FlightSchool roots SHALL retain Python/browser/template
source and interleaved JPEG identities, preserving previous schemas and all
file/packet/aggregate/path/link/root/membership/final-read bounds. Integration
SHALL classify literal script/handler candidates and unresolved executable
fragments separately, with generated/semantic/domain/browser/runtime proof
explicitly unknown. It SHALL NOT delete directives, omit template/image roots,
load resources or claim that a grammar census is complete function coverage.

Adversarial controls SHALL cover missing artifacts and drift, canary expression/
helper/filter/loader non-execution, syntax/version/encoding/protocol/size/tree
bounds, references and normalized fragments. Qualify the actual82 templates
without app context; preserve refusals. Independent review, generated/semantic/
domain review, actual consumer/browser/provider/runtime/platform/hosted CI,
full lifecycle/current receipt and authorized delivery remain separate gates.


#### Scenario: Source contains mixed templates, browser code and image assets

- **WHEN** the declared FlightSchool roots enter current source admission
- **THEN** their entire bounded union is retained without removing directives or assets
- **AND** independent semantic, generated and runtime acceptance remains pending

### Requirement: Preserve ordered observations without inventing generated code

Worker wire `aviation/jinja-ast@2` SHALL attach zero-based Output child slots to
literal fragments, direct output expressions and direct-child forms/constants,
retaining nearest-form ancestry. Slots order parts within one Output node only;
control flow, includes, escaping, helper results and rendered streams SHALL NOT
be synthesized by joining them. Normalized text retains unknown raw byte columns.

Packet `aviation/application-function-audit@7` SHALL preserve all v1-v6 contracts
and bounds and bind Jinja3.1.6/MarkupSafe3.0.4 plus the existing exact Python,
HTML/TypeScript and Clojure versions. It adds explicit jinja-template entries with
`literal-candidates-with-unclassified-output` analysis, authored grammar/candidate/
unclassified counts, and opaque-image entries for .jpg/.jpeg with only hash and
not-analyzed status. Only opaque images permit binary authored reads; every other
source retains UTF-8 validation. Image identities establish neither MIME validity
nor absence of executable content. Keep512KiB/file,1MiB/packet,8MiB combined bytes,
1024 authored entries,256 opaque cache observations and all root/final-read guards.

Literal fragments and string constants SHALL be inspected independently with the
pinned HTML fragment parser. Complete located script pairs and event attributes
may yield syntax-only JavaScript function candidates. Context, escaping, runtime
and full source coverage remain unestablished. Retain every fragment as having
unclassified context, plus unresolved output expressions and references. Unclosed,
foreign/active-boundary, unsupported-type and syntax-unavailable candidates SHALL
be explicit; no parser repair, ignored fragment or unknown output becomes zero
executable coverage. Do not load external resources, render or evaluate content.
Bound candidate/tree/depth/error counts and preserve fixed refusals on overflow.

The result SHALL keep candidate counts separate from ordinary source function
counts and expose pendingTemplateApplications even when source membership is
complete and pendingApplications is empty. Repository-wide/semantic/behavioral/
generated proof stays false. Complete membership is source visibility, not a
completed function/domain audit. Full FlightSchool roots are app, frontend/src,
app.py, config.py and app_secrets.py, with complete union across bounded parts.

Candidate extraction SHALL bound all script tags (parsed or not) to32/template,
combined candidates/functions to1024/template, HTML nodes/depth to200000/256,
parse errors to32/fragment and emitted function names to256UTF8 bytes. Locations
are UTF16 offsets in independently normalized fragments or relative extracted
script/synthetic handler positions; never label them raw template byte columns.

#### Scenario: Literal fragments surround dynamic output or conditional branches

- **WHEN** grammar and literal syntax candidates are reported
- **THEN** fragments and branches remain separate with context and execution unproved
- **AND** pending template inventory is explicit even when membership is complete

### Requirement: Bound artifact transport before publication

Production preparation SHALL disable redirect following and ambient proxies before
contact, and SHALL use an owned standard-library worker with a thirty-second total
deadline per artifact. Parent size/hash validation and exclusive private publication
remain required. A timeout SHALL kill and wait for that direct child and refuse
without publishing its artifact. This bounds each requested worker lifetime, not
the entire multi-artifact command, hard kernel operations or arbitrary descendants.
Injected opener fixtures do not establish production transport deadline evidence.

#### Scenario: A locked origin redirects or trickles bytes

- **WHEN** a response redirects or fails to complete within its artifact deadline
- **THEN** no redirect target is contacted and no unverified artifact is published
- **AND** actual loopback redirect/proxy/trickle controls observe refusal and owned child settlement
