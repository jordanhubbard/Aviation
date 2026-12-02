# Credential authority in service adapters

Owning issue: [#672](https://github.com/jordanhubbard/Aviation/issues/672).
This contract extends the local credential service to the existing application
configuration adapters. It does not introduce browser credentials or change
provider entitlements.

An enrolled normal service must resolve a logical credential through its own
compiled-client namespace before opening a legacy store or consulting environment
values. A logical credential can have an ordered canonical key and explicitly
registered legacy aliases. A present central record or tombstone is authoritative:
the first managed key in that order selects the value or revocation. A central
transport, protocol, authentication or revision failure must propagate as failure.
Only a group for which every central key has never been managed may consult the
legacy canonical store, registered aliases and permitted environment fallback.
Alias selection is one authenticated `resolve` operation over at most seventeen
ordered keys, including the canonical key. The store reads the group under one
shared lock; separate per-alias reads do not establish this snapshot. A managed
resolution returns its selected key, including for tombstones; an unknown group
omits it. The typed Node and Python bindings reject selection outside the requested group. Endpoint
alternatives that need different composition (URL versus host) must use this
selection before any legacy fallback.
Alias groups must be bounded and contain explicit names; they are not a search
across services or provider accounts.

Configuration adapters must retain whether resolution was managed, so a revoked
endpoint cannot accidentally activate a legacy host-derived endpoint. Raw empty
strings remain values; only explicit absence enables an allowed default. A
credential loader's cache must not hide central rotation or revocation.

Normal settings writes and deletes must use the same authenticated namespace as
reads. They fetch the current revision and perform one compare-and-swap operation;
a conflict is reported and never silently retried or redirected to the legacy
store. Deleting a never-managed key creates an authoritative tombstone. Central
metadata enumeration must omit values and must not invent creation/update times.
An isolated E2E run continues to use its explicitly selected, run-owned fixture
provider; enrollment must never redirect those fixture mutations to production.

Each service composition must remove direct environment-first credential paths.
Nonsecret paths, ports, build metadata and feature switches remain ordinary
configuration. Source-only enrollment of a normal app does not establish enrollment
of separately rendered workers or a native service with another environment file.
Those actual deployment paths require their own source and hosted qualification.

Acceptance uses disposable credentials, aliases, stores and service compositions.
It covers central rotation, tombstones, unknown keys, malformed replies, denied and
unavailable service outcomes, stale legacy inputs, CAS conflicts and isolated-run
separation. No provider request or real account-data mutation is needed.


## Delivery boundary

The initial adapter change covers the native atomic alias/metadata operations,
Node/Python/Clojure bindings, the Node and Python keystore adapters, Python
AviationConfig, shared RCC explanation configuration and the Chat gateway reader.
This is a staged delivery under #672. Direct credentials in the other application
adapters, worker enrollment, native environment migration and hosted qualification
remain separate acceptance items on that issue; passing these shared checks does
not establish those application paths.
