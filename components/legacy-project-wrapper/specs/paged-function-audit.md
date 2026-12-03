---
name: Composed static source audit
summary: Bounded complete authored parts and separate opaque cache observations.
kind: api
---
# Bounded composed application source audit

Issue: #649, parent #442. This specification extends the static inspection
contract; it does not approve application, provider or database execution.

## Requirement: Compose the complete declared source union

Schema `aviation/application-function-audit@6` SHALL admit one to eight uniquely
named parts per reviewed application, each containing one to 128 authored file
entries. The packet SHALL contain at most 1,024 authored entries in total.
Part IDs match `[a-z][a-z0-9-]{0,47}`. Every declared source file belongs to exactly
one part. No partial part or application result constitutes success. Existing
v1-v5 schemas retain their 128-file application cap and field contracts.

The existing 512 KiB file, 1 MiB packet, 8 MiB aggregate bytes, sixteen roots,
4,096 directory entries and depth 24 bounds SHALL remain. Paths, links, UTF-8,
source hashes/counts, complete membership and final rereads remain enforced.

#### Scenario: A complete source union spans several bounded parts

- **WHEN** every authored member appears exactly once across valid parts
- **THEN** the complete union may be admitted within unchanged aggregate limits
- **AND** duplicate, omitted, oversized or late-changing members refuse

## Requirement: Observe cache candidates without claiming source equivalence

V6 alone SHALL observe at most 256 opaque cache candidates across the packet,
separately from authored entries. Only paths shaped as
`__pycache__/<module>.cpython-<two-or-three-digits>[.opt-0..2].pyc` qualify, and
the adjacent `<module>.py` must be included as Python source in the same app,
possibly on another part. A filename does not establish valid bytecode, origin,
Python version, source derivation or executable equivalence. The audit SHALL NOT
import, unmarshal, execute, remove or rewrite candidates. Other `.pyc` paths and
cache paths in authored parts SHALL refuse.

Opaque observations SHALL report relative path, corresponding source path,
size, SHA-256 and unproved origin/derivation/executable coverage in results;
cache identities SHALL NOT be authored into source packets. Absent caches are
allowed between runs. Candidate reads retain regular single-link, bounded binary
read guards and unchanged aggregate byte accounting. All observed content and
whole declared membership SHALL be reread before success. Raw membership is
bounded at 1,280 files/app; authored and cache packet limits remain separate.

#### Scenario: An adjacent cache candidate is observed

- **WHEN** a bounded cache-shaped file has its adjacent Python source in the authored union
- **THEN** its opaque byte identity appears only in the current result
- **AND** validity, origin, derivation and executable coverage remain unproved

## Scenarios

- More than 128 authored files across bounded parts succeeds only with a complete
  unique union; duplicates, omissions, overflow and late edits refuse.
- The same authored packet admits a clean checkout and a checkout with paired
  opaque candidates, reporting different observations without claiming runtime proof.
- Invalid UTF-8 source, unpaired/unsupported caches, links, changed cache bytes
  or added/removed members during inspection refuse.

Independent review, hosted/platform checks, full lifecycle/current receipt,
semantic/domain/generated code review and real consumer/browser/provider/runtime
acceptance remain separate gates under #442.

Final fences are sequential point-in-time rereads, not a filesystem snapshot or
continuous custody after a file's last check. Concurrent edits after that check
remain a limitation; reported results must not claim atomic checkout identity.
