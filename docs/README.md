# Project guide

Aviation is a monorepo of flight planning, flight tracking, weather, training, and
analysis applications with shared aviation data and UI packages. The existing
applications are retained under `components/legacy-project-wrapper/implementation`
while their native Literate AI Components are developed and qualified.

KMLab's Flight Track Analyzer is fully contained here. Aviation is its sole source
for development, tests, builds, and deployment; the original KMLab repository is
archived and retained only as a historical record.

Start with [getting started](user/getting-started.md) for installation and usage.
Use [GitHub Issues](https://github.com/jordanhubbard/Aviation/issues) for current
development status. The [work index](roadmap/active-work.md) retains design links;
[the tracking guide](development/issue-tracking.md) describes the workflow.

The owner has retired the unused Flight School experiment. Removal and deployed
retirement acceptance are tracked in [#792](https://github.com/jordanhubbard/Aviation/issues/792).
The [earlier School gateway contracts](history/flightschool-gateway.md) are historical,
not supported API instructions.

## Development

The [Node syntax caller inventory](development/node-syntax-qualification.md) records explicit grammar qualification and unresolved historical/upstream boundaries.

The [static source audit](development/application-function-audit.md) separates current declared membership from pending generated, semantic and runtime acceptance.

This project is built with [Literate AI](https://github.com/jordanhubbard/literate-ai).
The [framework flow](user/framework-flow.md) explains the specification-led lifecycle,
and the [project map](user/project-layout.md) identifies the authority for a change.

```mermaid
flowchart LR
    Spec[Component specification] --> Plan[Resolved plan]
    Flavor[Selected Flavors] --> Plan
    Parent[Exact repository ancestor DAG] --> Plan
    Default[Removable +make preference] -.-> Plan
    Skill[Exact skills] --> Plan
    Plan --> Generate[Disposable source]
    Generate --> Verify[Validate, build, and test]
```

See [readable specifications](user/specifications.md),
[models and generation](user/models-and-generation.md),
[private test matrices](user/test-matrix.md),
[security](user/security.md), [skill boundaries](architecture/skills.md), and the
[authority learning loop](architecture/authority-learning-loop.md), the
[mission-specification map](architecture/mission-specification-composition.md), and the
[traceability rule](architecture/design-traceability.md) when those concerns apply.

Initialize from an organization or product repository with
`litai init PATH --from URL[#REVISION]`. Literate AI resolves every ancestor without
executing repository code, then records exact commits and inherited catalog provenance.
Use `litai update` to re-resolve that chain and `litai reparent URL|none` to review an
explicit parent change.

The existing application guide, installation notes, and API references remain in
[the retained Aviation documentation](../components/legacy-project-wrapper/implementation/docs/).
The retained workspace is operated through `litai.harness.mk` while its original
entrypoints are restored and qualified.

## Adoption decisions

- [Legacy project lift-and-shift decision](decisions/0001-legacy-project-lift-and-shift.md)


## Aircraft document research

The [aircraft library contract](architecture/aircraft-library.md) defines original-preserving
POH/AFM ingestion, source discovery, ICAO/registration associations and cited answers.
Configuration and use are documented in the retained Flight Planner README.
[Offline W&B reference packs](development/weight-balance-reference-packs.md)
document explicit candidate-only catalog bootstrap and later source association/review.

The [sourced-performance contract](architecture/aircraft-performance.md) defines original-pinned
transcriptions, explicit review, applicability and bounded calculations.
The [route hazard assessment contract](architecture/route-hazard-assessment.md) defines
timed altitude-profile assessment, source coverage and uncertainty semantics.


The [charts and navigation contract](architecture/charts-navigation.md) defines FAA
chart acquisition, original preservation, georeferenced display and current CIFP ingestion.

The [offline and cockpit contract](architecture/offline-cockpit.md) defines durable
flight packages, disconnected operation and the local GDL90 receiver bridge.
- [Suspicious METAR assessment](architecture/metar-consistency.md): bounded comparisons, original observations and explicit uncertainty.
- [FAA NMS NOTAM integration](architecture/nms-notams.md): authorized provider contract, cadence, shared cache and consumer acceptance.
- [Aircraft registration tracking](architecture/registration-tracking.md): provider comparison, privacy boundaries and the private one-shot v1 operation.

The [browser CI runner guide](development/browser-ci.md) records the supported
managed-Chromium runner and the verification required before changing it.

- [Credential authority](architecture/credential-authority.md): atomic aliases, revocations, shared settings and isolated fixture boundaries.

- [Missions build-tool provenance](development/missions-build-tools.md): pinned launcher/JAR digests and bounded installation failures.

The [release gate inventory](development/release-gates.md) lists every active CI job/step, release and deployment check, scoped native/operational acceptance, attributable findings and removed duplicate or ineffective gates.
