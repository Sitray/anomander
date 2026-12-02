# Contributing

ANOMANDER is built with [Gentle AI](https://github.com/Gentleman-Programming/gentle-ai) and its Organic Driven Development (ODD) workflow. The [PRD](PRD.md) is the source of truth, and the ontology in [`docs/`](docs) is the public specification: every contribution must respect it. Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Workflow

1. **Start from the PRD.** Every change traces to numbered requirements (`R-#`) and, for user-facing text, to the verbatim strings in PRD §12. If a change needs a new requirement, update the PRD first.
2. **One feature document per milestone.** Substantial work gets `odd/tasks/<feature-name>.md` before the first source write (PRD §18). It is a local working note: `odd/` is git-ignored and never committed. Its `## Specs` quote the relevant `R-#`, their acceptance criteria and the §12 strings verbatim; `## Log` starts with the request that opened it.
3. **Test first.** Write the failing test for an acceptance criterion, watch it fail for the right reason, then make it pass.
4. **Only essential tests.** Each test pins one requirement, guard or contract, and you should be able to name it. Prefer end-to-end tests through the public interface over several unit tests of the same behaviour. No filler: no tests that restate types or schemas, repeat a case with trivial variations, or re-check what another test already proves.
5. **Commit in reviewable units** of about 400 changed lines, with tests and docs next to the behaviour, using [Conventional Commits](https://www.conventionalcommits.org/).
6. **Keep the design order.** World and ontology, then truth and authority, then capabilities, then providers. Never let a provider define a capability.

## Checks

Every change must pass:

```sh
pnpm biome check .
pnpm typecheck
pnpm test
```

GitHub Actions runs `.github/workflows/ci.yml` on every pull request and push to main, on macOS, Windows and Linux. Before you open a pull request, run `scripts/ci-local.sh`: it runs the same checks as `.github/workflows/ci.yml` that a Mac can run (the TypeScript and Rust checks, the dependency audit, the Mac app build, and the daemon image with its smoke start) and says which jobs it skipped: the Windows and Linux ones, and the cargo audit or the `rust-version` check when `cargo-audit` or that toolchain is not installed. It runs on the Node major in `.node-version` when Homebrew has it (`brew install node@24`), and warns when it has to use another one.

Dependabot (`.github/dependabot.yml`) still opens version updates for the pnpm workspace, but it raises no security alerts and no security updates for it: pnpm 12 writes `pnpm-lock.yaml` as two YAML documents, which Dependabot's dependency graph does not read. `pnpm audit` covers part of that gap: it checks the locked packages against the npm advisory database, though it opens no pull request. CI's `audit` job and `scripts/ci-local.sh` run `pnpm audit --audit-level high`, which fails on high or critical ones; to see them all, run:

```sh
pnpm audit
```

`pnpm coverage` runs the same tests and measures their coverage: a summary in the terminal and an HTML report in `coverage/` (git-ignored). It has no thresholds; it measures, it does not gate.

The end-to-end tests run with `pnpm test`, against the fake Telegram API. When a processor or prompt changes, also run `pnpm eval:receipts`, which calls live models to measure how well they read the receipts, and `pnpm eval:text`, which measures how well they interpret messages (PRD §15).

## Rules that are easy to break

- `packages/core` imports nothing outside itself except the packages its boundary test allows (PRD R-15 AC2).
- Nothing personal goes in the repository: expenses, categories, policies and permissions live in the local database, and secrets live in `.env`.
- The processor only returns inferences and proposals. Only deterministic code writes to the database: `packages/core` decides, `packages/daemon` stores.

## Requirements

Node 24.2 or later (see `.node-version`), pnpm (the version in `package.json`, through Corepack) and Docker.

## Cutting a release

For the maintainer. The Mac app is built on a Mac with Apple silicon, the Windows installer by GitHub Actions (`.github/workflows/release.yml`), and both go to the same draft release.

1. **Version.** Set the new version in `apps/desktop/src-tauri/tauri.conf.json` (the version the app and the file names show), `apps/desktop/package.json` and `apps/desktop/src-tauri/Cargo.toml` (and `Cargo.lock`, which `cargo check` updates), move the CHANGELOG's "Unreleased" under `## [X.Y.Z] - <date>`, and merge to `main`. That section, with the list of builds and how to check them, is the release's notes (`scripts/release-notes.sh`): with no section, or an empty one, the release stops.
2. **Tag.** `git tag -a vX.Y.Z -m vX.Y.Z` on that commit, then `git push origin vX.Y.Z`. The push starts the Release workflow, which creates the draft release, runs `pnpm test` and `cargo test` on Windows, and adds `ANOMANDER_X.Y.Z_x64-setup.exe` with its SHA-256 (about 30 minutes). If a test fails, the draft stays without the installer.
3. **Mac.** `scripts/release.sh vX.Y.Z`, with `gh` logged in. It checks that the tag is on origin and matches the version and that the CHANGELOG has its section, builds from a clean worktree of the tag, signs the app ad hoc, and uploads `ANOMANDER-X.Y.Z-macos-arm64.zip` and its SHA-256 to the draft. `--dry-run` does everything but the upload; `--check` only checks the tag.
4. **Publish.** When the draft has the four files, publish it: "Edit" → "Publish release" on GitHub, or `gh release edit vX.Y.Z --draft=false`.

If the workflow cannot run, build the installer on a Windows PC from the tag with the workflow's steps (`pnpm install --frozen-lockfile`, `pnpm test`, `cargo test` in `apps/desktop/src-tauri`, `node scripts/stage-daemon.mjs win32-x64`, `pnpm --dir apps/desktop tauri build --ci --bundles nsis --config src-tauri/tauri.release.conf.json`) and add it with `gh release upload vX.Y.Z <installer> <installer>.sha256`.
