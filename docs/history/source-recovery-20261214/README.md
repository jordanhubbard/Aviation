# Recovered Madmax source states

This is archival data from the source-storage cleanup. It preserves 19 worktree states and 12 saved stashes. It does not integrate their implementation changes. The manifest records separate index and working trees, original base commits, status, untracked paths, deleted paths and file hashes. File modes and bytes live in the Git bundle. Original source indexes, stash refs and reflogs remain intact in the retained source backup.

## Restore

Use a separate disposable clone. Fetch the prerequisite commit IDs listed in `manifest.json` from this repository as needed, then run:

```sh
git bundle verify /path/to/recovered-states.bundle
git fetch /path/to/recovered-states.bundle 'refs/recovery/*:refs/recovery/*'
git switch --detach <manifest-working-commit>
```

To reconstruct the original staged/unstaged split in that disposable clone, start at the recorded working commit, use `git reset --soft <base>`, then `git read-tree <index-tree>`. This preserves the working files while restoring the original base and index tree. Paths marked `??` in original status then remain untracked. Intent-to-add flags and other raw-index cache flags are recorded in the original status/index hash and remain available in the retained raw source index; ordinary Git trees encode file content and modes.

The bundle was verified and unpacked against an independently cloned full hosted object store. All recovered index and working commit trees were checked against the manifest. SHA-256 is recorded below. Existing matching historical commits are provenance, not claims of integration or obsolescence.

Bundle SHA-256: `3f06769d3a486b0b51bee410291d34a425ee32bb78a99ce498667cb9ac01410a`
