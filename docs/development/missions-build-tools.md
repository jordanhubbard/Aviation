# Missions build-tool provenance

The Missions image installs Leiningen 2.13.1 with a pinned launcher and
standalone JAR. Both artifacts are SHA256-verified before installation or
execution. The unmodified launcher uses the verified preseeded JAR under
`/opt/lein/self-installs`; download, checksum, permission or version failures
exhaust at most three attempts and then fail the image stage.

| Artifact | Pinned source | SHA256 |
| --- | --- | --- |
| Launcher | Commit `5590616f8b53e4cda4e9006012f373e5956df43f`, blob `230cb0962931b3d6329f027094b04b1aec6e3f54` | `ebe1a55e545ef48d83c465d5f4989f8765a7d57c901e8b7b939b33892256fb81` |
| Standalone JAR | Release `2.13.1`, asset `734470778`, 17,055,629 bytes | `2e4c36cbaef717d0fa589a1f95e4c526a1cb6c35b48dc92e6dbb30d6f8595b5c` |

The JAR digest comes from [official release asset metadata](https://api.github.com/repos/technomancy/leiningen/releases/assets/734470778).
The launcher bytes were decoded from the [immutable Git blob](https://api.github.com/repos/technomancy/leiningen/git/blobs/230cb0962931b3d6329f027094b04b1aec6e3f54); its Git blob identity and SHA256 were independently reproduced.
The Docker download uses that immutable blob API with the raw media type, whose
returned bytes were separately checked against the same SHA256.

The official launcher at this commit contains a stale self-bootstrap checksum
that differs from the published release JAR digest. Preseeding the independently
verified JAR supplies the published artifact without modifying the launcher.
This records upstream GitHub provenance; publisher-signature verification is a
separate trust claim.

Installation tests fault-inject tool boundaries around the actual Docker RUN
program. They qualify failure handling, while canonical AMD64 builds and actual
isolated browser/session checks qualify the resulting application image. No
operator credential is needed for artifact downloads or those tests.
