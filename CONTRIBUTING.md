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
