---
name: Isolated Clojure reader form census
summary: Checksum-bound artifacts and bounded unevaluated reader observations.
kind: api
---
# Clojure reader-form audit

### Requirement: Read source without evaluating its program

V5 SHALL preserve v1-v4 and add .clj entries with exact Clojure1.11.1 reader and
three checksum-bound parser artifacts from the declared lock. A selected absolute
AVIATION_AUDIT_JAVA and AVIATION_AUDIT_CLOJURE_HOME SHALL be required for Clojure;
the checker never downloads dependencies or runs an app's project tool, namespace,
imports, macros, database or code. Its child SHALL receive only admitted source
bytes as canonical base64 stdin, a minimal environment and the exact parser jars
on the classpath. Disable reader eval, constructors and all tagged readers. Refuse
reader conditionals, syntax-quote/unquote and alias-dependent constructs instead
of evaluating or silently selecting them. Local ::keywords use a synthetic reader
namespace, not the target namespace's semantic resolution. No app namespace loads.

Bound the JVM to128MiB heap,512KiB stack and a5s SIGKILL request; retain missing/
signaled/timed-out outcomes as unavailable, never settlement or descendant proof.
Existing512KiB file,1MiB packet,8MiB source,128-file/4096-entry/disjoint-root and
final read fences remain. Input is strict UTF8 (including BOM bytes in its hash),
reader traversal<=200000 nodes/depth256, explicit function forms<=1024 and names
<=256 UTF8 bytes. Output stays<=512KiB with fixed diagnostics, strict fields,
source SHA256/parser identity and canonical base64 fields; never echo exceptions.

#### Scenario: A source form requests evaluation or a parser is unavailable

- **WHEN** reader effects, unsupported forms, bad artifacts or a parser timeout occur
- **THEN** admission refuses without loading target namespaces or replaying work
- **AND** the bounded child outcome remains distinct from arbitrary descendant settlement

### Requirement: Separate syntax inventories from expanded implementations

Recognize only unqualified/clojure.core defn, defn-, defmacro, fn, fn* and defmethod
reader forms, including anonymous #() expansion. Count ordinary and quoted/
metadata function forms separately and report stable traversal ordinals, not
metadata-supplied source locations. Quoted/discarded code does not establish a
runtime function. Macro expansion, generated bodies, compiler validity, target
namespace resolution, semantic duplication and runtime behavior remain unproved.
Do not add Clojure form counts to JS/Python body counts or claim zero hidden code.

Inspect maximal literal (str ...strings...) and standalone string HTML candidates
containing script tags without calling str or any target function. Strings under
a literal concatenation SHALL not be counted twice. Bound candidate data to256KiB
and the overall output limit. Feed recovered literal HTML to the existing strict
HTML checker, recording its documents/scripts/handlers/body counts separately.
Retain explicit unknown coverage for other dynamic/string/macro constructions.
In particular the known Swagger literal concatenation SHALL contribute its inline
JavaScript and external script declarations without fetching resources.

#### Scenario: Source contains reader eval or constructors

- **WHEN** #=, a tagged handler or a record/constructor literal requests effects
- **THEN** reading refuses and no synthetic marker is created
- **AND** namespace/import/top-level side effects in ordinary forms remain unevaluated

#### Scenario: Counted source or parser output changes

- **WHEN** source/parser/hash/version/protocol/count/membership/final read differs
- **THEN** the current audit refuses, preserving prior attempts and unknown coverage

The separate artifact preparation CLI SHALL fetch only declared public Maven
URLs, bound and verify exact byte counts/SHA256 before publishing each jar into
an exclusively new private directory, preserve existing caches/links and partial
failure evidence, and emit fixed refusal diagnostics. The checker never invokes
it implicitly. CI SHALL select its own Java/runtime and prepare its disposable
artifact directory explicitly, retaining separate hosted execution acceptance.

A bounded lexical guard SHALL reject syntax-quote/unquote outside strings,
comments, regexes and character literals before the reader can expand special
forms without resolver callbacks. Reader-generated #() remains explicitly
counted; this does not enable general macro expansion or target evaluation.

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
