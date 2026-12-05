---
name: Missions ordinary runtime logging
summary: Intentional INFO default with retained diagnostics and explicit operator configuration.
kind: specification
---
# Missions ordinary runtime logging

Owner: [#727](https://github.com/jordanhubbard/Aviation/issues/727).
This is a private application-startup policy. The internal Clojure helper takes no
arguments, returns nil and changes only the ordinary root logging threshold. It
adds no HTTP/MCP operation, SDK export, provider request or credential surface.

## Requirement: Intentional ordinary logging

Before database/server startup, Missions SHALL set the default Logback root level
to INFO when the existing JVM logback.configurationFile property is missing or
blank. Preserve appenders, INFO startup and WARN/ERROR diagnostics, and existing
explicit per-logger behavior. Do not use OFF, remove errors or install a test-only
threshold override to satisfy qualification. Do not alter routes, authentication,
review actions, identifiers, persistence, source data or provider behavior.

### Scenario: Default production launch

With no explicit logging configuration, call the actual startup policy and verify
that DEBUG is disabled while INFO/WARN/ERROR remain enabled and emitted. Preserve
all existing backend assertions. In an actual packaged signed instance, exercise
browser/H2 flows and require the existing bounded full terminal capture plus normal
namespace/broker/application outcomes, zero residual rows and owned cleanup.

## Requirement: Delegate explicit operator configuration

A nonblank existing JVM logback.configurationFile property SHALL retain its native
Logback behavior rather than being replaced by this default policy. The helper
may inspect the property only to distinguish missing/blank from nonblank. It SHALL
NOT open or read the referenced configuration, log the property value or contents,
add a new fallback, or interpret configuration contents. Native Logback remains
responsible for loading configuration and its diagnostics. Tests SHALL restore the prior global logger/property state and
avoid external files, network, credentials or normal application data.

### Scenario: An explicit native Logback configuration is selected

After selecting an explicit property in an isolated test JVM, verify the helper
leaves the configured logger level/appenders unchanged. A blank property still
selects the ordinary INFO policy. Keep real packaged/default behavior separate
from these process-local policy controls and from native Component acceptance.

Preserve the original DEBUG probe and refused over-bound #726 attempt; a later
successful default does not retroactively admit them. This contract does not
raise the one-MiB controller capture bound or approve truncating producer records.
