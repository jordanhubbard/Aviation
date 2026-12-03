---
name: Locked private explanation runtime packaging
summary: Shared lockfile custody for native and image application artifacts.
kind: specification
---
# Locked explanation packaging

All application image and native packaging adapters that stage the shared
explanation runtime SHALL satisfy the private packaged runtime dependency custody
contract in the [explanation interface](../../aviation-ai-explanation/interfaces/explanation.md#private-packaged-runtime-dependency-custody).
Use the shared injected-workspace deployment path, preserve the source lockfile
and synchronize built workspace outputs before producing the frozen production
artifact. Do not fall back to unlocked legacy deployment. The Meta App adapter
uses the same workspace packaging policy for its owning runtime.

Native deployment SHALL reject uncommitted changes to every packaging authority
input, including workspace configuration and patches. Relocation SHALL preserve
working package exports, contained links, pure JavaScript platform portability,
public source revision and owned staging cleanup on success, failure and stop.
Tests SHALL compare the actual packaged external integrity records and dependency
snapshots against the source lock and admit installed public package versions.
No HTTP/MCP operation or private credential interface changes in this packaging
repair. Packaged runtime and hosted delivery require separate evidence.
