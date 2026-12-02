<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/logo-dark.svg">
    <img src="docs/media/logo.svg" alt="ANOMANDER" width="420">
  </picture>
</p>

<p align="center">
  A personal assistant on your computer that keeps your expenses, uses your tools and acts on your screen,<br>
  and asks before anything that matters.
</p>

<p align="center">
  <a href="https://github.com/Sitray/anomander/releases/download/v0.2.0/ANOMANDER-0.2.0-demo.mp4"><img src="docs/media/computer-control.gif" alt="Asked to send a draft, ANOMANDER types it in the mail app while the menu bar shows a wave, asks before pressing Send, and the notch says Finished" width="820"></a>
</p>

<p align="center">
  <a href="https://github.com/Sitray/anomander/releases/download/v0.2.0/ANOMANDER-0.2.0-demo.mp4"><b>▶ Watch the 90-second demo</b></a> (MP4, 26 MB)<br>
  Open source, for macOS and Windows: a Tauri 2 and Rust app, a TypeScript daemon, MCP connections and any model.
</p>

<p align="center">
  <a href="https://github.com/Sitray/anomander/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Sitray/anomander/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/Sitray/anomander/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Sitray/anomander?include_prereleases&sort=semver"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="macOS (Apple silicon) and Windows" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-lightgrey">
</p>

<p align="center">
  <a href="#download">Download</a> ·
  <a href="#what-you-can-ask-it">What you can ask it</a> ·
  <a href="#how-its-built">How it's built</a> ·
  <a href="#getting-started">Run it with Docker and Telegram</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

## What you can ask it

You just write. ANOMANDER decides from your words whether to log something, look at the screen, act on the computer or use one of your connections, and says which.

| You write | ANOMANDER |
| --- | --- |
| `€23 dinner at Casa Julián` | Logs a €23.00 restaurants expense. |
| *a photo of a receipt* | Reads the merchant, the total and each line, and marks what it inferred. |
| `How much have I spent this month?` | Answers from your ledger, never from memory. |
| `Remind me tomorrow at 9 to call the dentist` | Sets the reminder and tells you when it is due. |
| `What's on my screen?` | Takes a look and answers. The capture is never stored (macOS). |
| `Open Notes and write: buy bread` | Does it step by step, and waits for **Allow** before Enter or anything that sends, pays or deletes (macOS). |
| `What is still open in the launch plan in Notion?` | Calls your Notion connection, after **Allow** or **Always allow** for that tool. |
| `Search the web for tomorrow's weather` | Searches the web, or offers **Add web search** if it is off. |
| `What do you know about me?` | Says what you told it and what it deduced; the Memory screen lets you **Forget** each one. |

<p align="center">
  <img src="docs/media/expenses.jpg" alt="The Expenses screen: a month of expenses, each saying how ANOMANDER knows it" width="49%">
  <img src="docs/media/always-allow.jpg" alt="A Notion call waiting for Allow, Always allow or Stop, saying what Always allow covers" width="49%">
</p>

## Why it is different

- **Capability is not permission.** It can control your computer and call your tools, but a step of care or a tool that writes waits for you. That rule is enforced in code, not left to the model.
- **It knows what is true.** Every fact is kept as something you said, something it saw or something it deduced, and it tells you which. Recording an expense, yes; moving money, never.
- **Local first, any model.** Your ledger, memory and history stay in a database on your machine and your keys in the system's secret store. Use Claude, GPT, Gemini, a local model or your ChatGPT subscription. The screenshots here were taken with Claude Fable 5.2.

## How it's built

- **Desktop app.** Tauri 2 and Rust for the native parts (the menu bar, the notch, the system's secret store), with a React window. It runs the same daemon as Telegram.
- **Daemon.** TypeScript on Node 24 with a SQLite ledger. It reaches models through [pi-ai](https://github.com/earendil-works/pi) and your tools through MCP.
- **Core.** Pure functions for truth and authority. A test forbids it from importing the daemon, any app or any provider SDK ([`docs/stack.md`](docs/stack.md)).
- **Tests.** Vitest and fast-check property tests, the real Telegram bot run end to end against a fake Telegram API, and Rust tests. Evals measure how well models read receipts and messages ([`evals/`](evals)).
- **CI.** Lint, typecheck and tests on macOS, Windows and Linux, a minimum Rust version check, app builds for both platforms, a Docker smoke build and dependency audits ([`ci.yml`](.github/workflows/ci.yml)).

How the pieces talk is in [How it fits together](#how-it-fits-together).

## Quick start

1. **[Download](#download)** the app for a Mac with Apple silicon or for Windows, and open it (the builds are unsigned: the download section says how to open them the first time).
2. **Set it up**: choose a model provider and paste its key, or connect a subscription. Telegram is optional.
3. **Write** something from the table above.

Prefer a server? [Run it with Docker and Telegram](#getting-started). Want to build it? See [Run the Mac app](#run-the-mac-app) or [Run the app on Windows](#run-the-app-on-windows).

> Status: version 0.2.0, milestones M0 to M6 of the [PRD](PRD.md) roadmap (§17). See [What works today](#what-works-today), the [CHANGELOG](CHANGELOG.md) and the design in [`docs/`](docs).

## Download

Each release on [GitHub Releases](https://github.com/Sitray/anomander/releases) has the app with everything it needs, the daemon and the Node that runs it included: no checkout, Node or pnpm on your computer.

| File | For |
| --- | --- |
| `ANOMANDER-<version>-macos-arm64.zip` | A Mac with Apple silicon (M1 or later) |
| `ANOMANDER_<version>_x64-setup.exe` | Windows 10 or 11, 64-bit |

There is no download for an Intel Mac or for Linux: on an Intel Mac, build the app from source ([Run the Mac app](#run-the-mac-app)); on Linux, run ANOMANDER with Docker ([Getting started](#getting-started)).

Each file has a `.sha256` beside it to check the download: on the Mac, `shasum -a 256 -c ANOMANDER-<version>-macos-arm64.zip.sha256` prints `OK`; on Windows, `Get-FileHash ANOMANDER_<version>_x64-setup.exe -Algorithm SHA256` in PowerShell prints the hash, which must be the one in the `.sha256` file (PowerShell writes it in capitals). As with a build of your own, stop a Docker install first: two daemons on one bot fail (DK-2 AC2).

The builds are not signed by Apple or Microsoft (no paid certificate), so the system asks before it opens them the first time. The system's labels are given as on an English system, with the Spanish ones in parentheses:

- **macOS.** Unzip it, move `ANOMANDER.app` to Applications and open it. macOS says it cannot verify it and does not open it: close the message. Then open System Settings (Ajustes del Sistema) → Privacy & Security (Privacidad y seguridad), scroll to "Security" ("Seguridad"), press "Open Anyway" ("Abrir igualmente") beside the line about ANOMANDER, and confirm with your password. From then on it opens as any app.
- **Windows.** Run the installer. SmartScreen says it protected your PC: choose "More info" ("Más información") → "Run anyway" ("Ejecutar de todas formas").

Then set it up as in [Run the Mac app](#run-the-mac-app), step 4 (and step 5 on a Mac).

Updating: quit ANOMANDER, then replace the app in Applications with the new one, or run the new installer. Your data, setup and secrets stay. On the Mac, each version has a new ad hoc signature, so macOS asks again for your login keychain password the first time the new version reads each stored secret; "Always Allow" ("Permitir siempre") stops it asking until the next update. It may also ask again for Screen Recording and Accessibility: if a look at the screen or a task on the computer says it lacks the permission while its switch is on, turn the switch off and on again in System Settings (Ajustes del Sistema) → Privacy & Security (Privacidad y seguridad).

**Language and currency.** The app speaks English, or Spanish on a computer whose language is Spanish. On Windows there is no look at the screen or task on the computer yet. Telegram replies follow `ANOMANDER_LOCALE` (`es` by default for Docker, `en` for English; the app sets it from the system's language), see PRD §12. Amounts are in `ANOMANDER_CURRENCY` (`EUR` by default); stored expenses keep their own currency.

## What works today

| Where | What works | Spec |
| --- | --- | --- |
| Telegram | Text and receipt expenses, questions on what you spent ("¿cuánto llevo este mes?"), decisions with buttons, corrections, conversation memory, the weekly summary and the morning digest (both off until you ask for them), policies, categories, reminders and tasks, model login (`/login`), the setup guide (`/start`), tasks with connections and an export of your ledger as CSV and JSON files (`/exportar`) | [PRD](PRD.md) M0 to M5f; DK-11 for connections |
| Read API | A token-guarded, GET-only HTTP API over the views `gastos`, `lineas_de_compra` and `pendientes_de_confirmar`, off unless `ANOMANDER_API_TOKEN` is set | [`docs/read-access-prd.md`](docs/read-access-prd.md) (M5b) |
| Mac app | Everything below, with the same daemon, rules and ledger as Telegram | [`docs/desktop-prd.md`](docs/desktop-prd.md) (M6) |

The Mac app:

| Part | What it does | Spec |
| --- | --- | --- |
| Chat and setup | Talk to ANOMANDER in a window; the setup screen keeps the model keys and, if you use Telegram, the bot token in the macOS Keychain | DK-1 to DK-5 |
| Menu bar and notch | The menu bar icon shows a wave while ANOMANDER works. When the work ends, a drop grows out of the notch saying "Finished" ("Ha terminado") and retracts | DK-6 |
| No mode buttons | You just write. From your words the daemon decides whether to look at the screen, act on the computer or use your connections, and says which | DK-13 |
| A look at the screen | Captures the screen and answers about it. The capture is never stored | DK-9 |
| Tasks on the computer | One step at a time, at most 12. A routine step runs; a step of care (Enter, Space, Spotlight, the app switcher, a click on a send, pay or delete control, every fifth step) waits for "Allow" ("Permitir") | DK-10 |
| Connections | MCP servers from `mcp.json` or the Connections screen: one "Connect" for Notion, Linear and Atlassian, or any server by hand under "Advanced", with OAuth for servers reached by URL. A tool marked read-only runs; any other call waits for "Allow", shown in a plain line above its exact arguments, or "Always allow" for that tool of that server, listed in Connections with "Remove". "Always allow" holds only until the task has read what a tool answered: after that, that tool asks again | DK-11, DK-24 |
| Web search | Checked on the first setup, or the "Web search" card in Connections, adds `pi-web-access` (pinned, with its dependencies, in `pnpm-lock.yaml`). "Find me where to buy…" then searches the web instead of using the computer; with no key, searches go to Exa. Reading a page asks first | DK-11 AC11, AC13, DK-13 AC5 |
| Memories and history | Looks and computer tasks know what you told it about yourself. A local history of what it did answers "what did you do yesterday?" and is erased on request | DK-14 |
| Memory | A screen with what it remembers about you, each marked "You told me" or "I deduced it", and what it did, each with "Forget" | DK-18 |
| The conversation | Kept in the local database, Telegram included, for 90 days: the chat shows it again after you quit the app, and ANOMANDER picks up the last half hour after a restart. It is stored only on your machine (the last turns go to the model provider with each message, as below); "Erase conversation" or a confirmed "forget" erases it; forgetting one item in Memory erases only the messages that mention it | DK-16 |
| Subscription login | Connect ChatGPT or Kimi Code from the Subscriptions screen | DK-15 |
| Expenses | The Expenses screen shows a month's expenses, read only, with their total and how ANOMANDER knows each one ("You told me", "Inferred"); pending ones are counted apart | DK-17 |
| A ledger from Docker | Imports a ledger copied out of a Docker install into the app's empty one | DK-12 |

Not built yet:

- A signed app. The [download](#download) is unsigned, so the system asks before it opens the first time; signing, notarization and automatic updates are not planned for now.
- The export in the Mac app: `/exportar` there says to ask for it in Telegram.
- Google Calendar and Drive connectors.

## Vision

ANOMANDER is a personal assistant you can talk to about almost anything and that understands you. "Understanding" has three layers, and each is built differently:

| Layer | What it means | Where it comes from |
| --- | --- | --- |
| Converse | Talk about any topic: questions, explanations, ideas | The model, from day one |
| Know me | Know who I am, what I want and what I told it, separating what I said from what it inferred | The ontology and a memory with epistemic modes |
| Act for me | Carry matters to a verifiable result, within the permissions I grant | Capabilities and permissions, one matter at a time |

The first version has open conversation, a memory with epistemic modes and **a single matter delegated end to end**. Starting with one matter limits what ANOMANDER does, not what you can talk to it about. Each new matter (expenses, calendar, reminders) adds capabilities on the same foundation, and that is how the general assistant grows.

Open conversation follows the same rules as everything else: what I tell it is recorded as declared by me, what it deduces is recorded as inferred, and talking about something does not give it permission to do it.

## Decision and scope

ANOMANDER is defined by what it distinguishes, not by the tools it uses. These documents fix the minimal world it needs and test it against one real matter: **keeping my expenses**. I send it a receipt (or write "23 € cena") and it understands it, organizes it and records it without me having to administer anything.

It is a good first matter because it forces every kind of truth apart: what I declare ("23 € cena"), what is observed (the receipt photo), what ANOMANDER deduces (the total read from the photo, the category) and what ends up confirmed. It also has a clear authority boundary: recording an expense, yes; moving money, never.

Design order, never reversed:

1. World and ontology: what things exist.
2. Truth and authority: who may assert what, and who may authorize what.
3. Capabilities and operations: what the system must be able to do.
4. Providers: which stores, models, databases and apps implement those capabilities.

## How it fits together

```mermaid
flowchart LR
    subgraph doors["Front doors"]
        TG["Telegram bot<br/>apps/telegram"]
        DESK["Desktop app<br/>Tauri, Rust and React<br/>apps/desktop"]
    end

    subgraph daemon["packages/daemon"]
        CYCLE["Matter cycle<br/>(expenses)"]
        SCHED["Scheduler<br/>(reminders, summaries, retention)"]
        PROC["Processor<br/>(pi-ai)"]
        API["Read API<br/>(off by default)"]
    end

    subgraph core["packages/core"]
        TRUTH["Ontology and<br/>truth rules"]
        CONS["Consistency check"]
        AUTH["Authority check"]
    end

    DB[("SQLite ledger")]
    MODELS["Models<br/>API, subscription or local"]
    MCP["MCP servers<br/>Notion, Linear, your own"]
    SCREEN["Your screen and apps<br/>(macOS)"]
    OTHER["Your other apps"]

    TG <-->|messages and buttons| CYCLE
    DESK <-->|local channel<br/>packages/protocol| CYCLE
    DESK -->|looks and steps, after Allow| SCREEN
    SCHED --> CYCLE
    CYCLE -->|context| PROC
    PROC <--> MODELS
    PROC -->|inferences and proposals only| CYCLE
    CYCLE --> CONS
    CYCLE --> AUTH
    CONS --> TRUTH
    AUTH --> TRUTH
    CYCLE <-->|tool calls, after Allow| MCP
    CYCLE -->|writes what core authorized| DB
    OTHER -->|token, GET only| API
    API -->|reads the views| DB
```

The front doors only send messages and show answers. The processor never writes: it returns inferences and proposals. `packages/core` checks consistency and authority as pure functions, and only the daemon's deterministic code writes to the ledger what those checks allowed. Other apps read views through the read API and never touch the tables.

## Principles

1. **The model is a processor, not the system.** Claude, Gemini, DeepSeek or a local model are replaceable. ANOMANDER's identity, memory and rules live outside them. If changing the model makes it lose any of that, the design is wrong.
2. **Every assertion carries its epistemic mode.** Observed, declared, inferred and confirmed never mix. An inference does not become a fact because it was stored.
3. **Capability is not permission.** Being technically able to do something does not authorize doing it. Authority is granted by the principal (me), not by the model's confidence.
4. **Apps implement capabilities; they do not define them.** "Notify over Telegram" does not exist in the ontology. "Notify the principal" does, and Telegram is one way to do it.
5. **Only what deserves to survive survives.** The context of an execution dies with it; whatever is kept has a reason and an expiry.
6. **Minimum sufficient.** Each class exists because the workflow needs it. Everything else is added when a real matter asks for it.

## Open source

ANOMANDER is an open-source project in a public repository, released under the [MIT License](LICENSE). That adds four rules to the design:

1. **One principal per installation.** Anyone can deploy their own ANOMANDER; it is not a multi-user service.
2. **Nothing personal in the repository.** Expenses, categories, policies, permissions and the conversation live in the local database; tokens and keys live in the system's secret store (the macOS Keychain or the Windows Credential Manager), or for Docker in a `.env` file that is never committed.
3. **Providers are chosen at install time.** Whoever runs it picks their model (API, subscription or local) and their front door; the core assumes none.
4. **The ontology is public.** These documents are the specification: every contribution must respect it, and any app can be built on top of it.

To contribute, read [CONTRIBUTING](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). To report a vulnerability, see [SECURITY](SECURITY.md).

## What leaves your machine

Your data stays on the machine that runs ANOMANDER, except for what goes to these places:

| Where it goes | What goes there |
| --- | --- |
| The model provider you chose | What you write, the last turns of the conversation (at most 10, from the last 30 minutes), your memories, the recent history of what ANOMANDER did, the tools of your connections, receipt photos, and the screen capture of a look at the screen or of a task on the computer |
| Telegram, if you set up a bot | Your messages and receipt photos to the bot, and its replies and reminders |
| Exa (exa.ai), if web search is on | What ANOMANDER searches for, with no account. Another search engine or a proxy asks first; pages are read from your machine, after "Allow" |
| The servers you connect (Notion, Linear, Atlassian or your own) | The calls ANOMANDER makes to their tools. A tool marked read-only, or one you allowed with "Always allow", runs without asking; any other call waits for "Allow". A tool you allowed always asks again, with its exact arguments, once the task has read what any tool answered, so what a server answers cannot drive it |
| Apps holding your read API token | The views `gastos`, `lineas_de_compra` and `pendientes_de_confirmar`. Off unless `ANOMANDER_API_TOKEN` is set; an address off the machine also needs `ANOMANDER_API_ALLOW_PLAIN_HTTP=1` |

What stays local:

- The data folder: the SQLite database (expenses, categories, policies, memories, the conversation for 90 days and the history of what ANOMANDER did) and the receipt photos, readable by their owner only.
- Secrets: in the macOS Keychain or the Windows Credential Manager for the app, in `.env` and the login file at `ANOMANDER_AUTH_PATH` for Docker.
- Screen captures and receipt images in the conversation are never stored: a receipt is kept as its `[foto de ticket]` line. "Erase conversation", a confirmed "forget" and the 90-day retention erase the conversation for real.
- Backups: the daemon keeps copies of the database beside it (7 daily, 3 taken before an update of its format). "Erase conversation", a confirmed "forget", "Olvidar" on a memory in Memoria and a confirmed erase of the history (which erases the conversation) erase the same text from every copy too, after erasing the database. If a copy cannot be erased, the erase says it failed and that copy is left as it was, with the text still in it. "Erase conversation" and a confirmed "forget" or erase of the history can be tried again, but each try fails the same way while that copy stays. "Olvidar" in Memoria cannot be tried again: the memory is gone from Memoria, and its text stays in that copy until it is replaced by newer copies (a daily one after 7 newer daily copies) or you delete it. To delete it, stop ANOMANDER and delete the copies you no longer want, the files named `anomander.db.backup-*` in the data folder (named after your database file). What the 90-day retention erases, a replaced memory's old text and an erased action stay in older copies until newer ones replace them.
- Exports (`/exportar`) are files you asked for, under `exports/` in the data folder: nothing ANOMANDER erases touches them, so delete them yourself.

See [PRD](PRD.md) §16 for the full rules.

## Getting started

This runs the daemon with Docker, reached over Telegram. For the Mac app, see [Run the Mac app](#run-the-mac-app).

You need Docker, a Telegram account and a model: an API key, or a ChatGPT or Kimi Code subscription.

Get the code first:

```bash
git clone https://github.com/Sitray/anomander.git && cd anomander
```

1. **Create the bot.** In Telegram, send `/newbot` to [@BotFather](https://t.me/BotFather) and pick a name. It answers with a token such as `123456:ABC…`.
2. **Find your user ID.** Send any message to [@userinfobot](https://t.me/userinfobot). It answers with your `Id`, a number. The bot will serve only that ID.
3. **Fill in `.env`.**
   ```bash
   cp .env.example .env
   ```
   Then set these lines. This example uses Gemini; any provider-qualified model works (see [Connecting a model](#connecting-a-model)):
   ```env
   TELEGRAM_BOT_TOKEN=<token from @BotFather>
   ANOMANDER_PRINCIPAL_CHAT_ID=<your Id>
   ANOMANDER_MODEL=google/gemini-2.5-flash
   ANOMANDER_VISION_MODEL=google/gemini-2.5-flash
   GEMINI_API_KEY=<your key>
   ```
   With a subscription instead of a key, leave the key out and connect it in step 5. The other variables have working defaults.
4. **Start it.**
   ```bash
   docker compose up -d --build
   docker compose logs -f daemon
   ```
   The log should end with `anomander is listening on Telegram`. If the token or your ID is missing, the log says where to get it.
5. **Say hello.** Send `/start` to your bot. It answers `¡Hola!` when everything is set, or lists what is still missing. Send `/login` to connect a subscription.

Good to know:

| Situation | What to do |
| --- | --- |
| You changed `.env` | `docker compose up -d --force-recreate`; a plain `restart` does not reread it. |
| Something does not answer | `docker compose logs --tail 30 daemon`. Logs never contain your messages, tokens or keys. |
| You want to look at your data | The database lives in the Docker volume `anomander-data`. Copy it into the git-ignored `data/` folder with `docker compose cp daemon:/app/data/anomander.db ./data/anomander-copy.db`, so the copy can never be committed. |

## Run the Mac app

To build the app yourself instead of [downloading it](#download), from this repository, on your Mac. It starts the same daemon as Docker, so stop a Docker install first: two daemons on one bot fail (DK-2 AC2).

You need:

| What | Why |
| --- | --- |
| macOS | The app uses the Keychain, the menu bar and the notch. For Windows, see [Run the app on Windows](#run-the-app-on-windows); there is no Linux app |
| Node 24 and pnpm | The app runs the daemon with the first `node` on `PATH` (plus `/opt/homebrew/bin` and `/usr/local/bin`) |
| Rust 1.90 or later and the Xcode Command Line Tools | To build the Tauri shell |
| A code-signing identity | macOS ties each Keychain entry to the app's signature. An unsigned build gets a new one each time, so after every rebuild macOS asks for your login keychain password |
| A Telegram bot and your user ID, if you want | Only to talk to ANOMANDER over Telegram too ([Getting started](#getting-started), steps 1 and 2). Without them the app's chat works on its own |
| A model | An API key, or a ChatGPT or Kimi Code subscription |

Steps:

1. **Install.** Get the code as in [Getting started](#getting-started), then, from the repository root: `pnpm install`.
2. **Pick an identity.** `security find-identity -v -p codesigning` lists them.
3. **Build.**
   ```bash
   APPLE_SIGNING_IDENTITY="<identity name or hash>" pnpm --dir apps/desktop tauri build --debug
   ```
   The app is `apps/desktop/src-tauri/target/debug/bundle/macos/ANOMANDER.app`.
4. **Set it up.** Open the app and fill in the setup screen: choose the model's provider (a model is suggested for it) and paste its key, or connect a subscription from Subscriptions; "Test" checks the saved model with one real call. Telegram is optional: add the bot token and your Telegram ID to talk to ANOMANDER there too, or leave both empty to use the app's chat alone. "Web search" comes checked: leave it so to let ANOMANDER search the internet (the note beside it says what leaves the Mac), or uncheck it and add it later from Conexiones.
5. **Allow it.** In System Settings (Ajustes del Sistema) › Privacy & Security (Privacidad y seguridad), turn ANOMANDER on under Screen Recording (for a look at the screen) and Accessibility (for tasks on the computer). Until then the app says how and does nothing.

Good to know:

| Situation | What to do |
| --- | --- |
| You moved or deleted this checkout | Build again. The app runs the daemon from `packages/daemon/src/main.ts` of the checkout it was built in |
| You want to work on the window | `pnpm --dir apps/desktop tauri dev`, or the window alone in a browser. See [`apps/desktop/README.md`](apps/desktop/README.md) |
| You want the chat from any app | Cmd+Shift+Space opens it, and hides it again when it is in front (Ctrl+Shift+Space on Windows). Cmd+, opens the setup (Ctrl+, on Windows). If another app holds the hotkey, ANOMANDER works without it |
| macOS asks for the keychain password once | Entries stored by an unsigned build ask once. [`apps/desktop/README.md`](apps/desktop/README.md#signing-the-build) says how to clear them |

## Run the app on Windows

The same app, built from this repository on your Windows PC, with the chat, the setup, connections, subscription login and Telegram. A look at the screen and tasks on the computer are macOS-only for now: on Windows the app says they are not on Windows yet, and its text speaks of the Credential Manager and "este equipo", never of macOS (DK-20). As on the Mac, stop a Docker install first (DK-2 AC2).

You need:

| What | Why |
| --- | --- |
| Windows 10 or 11, 64-bit, with the WebView2 runtime | The window is drawn by WebView2. Windows 11 has it; on Windows 10 the installer fetches it |
| Node 24 and pnpm | The app runs the daemon with the first `node.exe` on `PATH` |
| Rust 1.90 or later with the MSVC toolchain (`rustup default stable-x86_64-pc-windows-msvc`) and the Visual Studio Build Tools with "Desktop development with C++" | To build the Tauri shell |
| A model | An API key, or a ChatGPT or Kimi Code subscription |

Steps, in a terminal (PowerShell or Git Bash):

1. **Install.** Get the code as in [Getting started](#getting-started), then, from the repository root: `pnpm install`.
2. **Build.**
   ```bash
   pnpm --dir apps/desktop tauri build --bundles nsis
   ```
   The installer is `apps/desktop/src-tauri/target/release/bundle/nsis/ANOMANDER_<version>_x64-setup.exe`, with the version of `apps/desktop/src-tauri/tauri.conf.json`. It is not signed, so SmartScreen asks before it runs: choose "More info" ("Más información") › "Run anyway" ("Ejecutar de todas formas"). `apps/desktop/src-tauri/target/release/anomander-desktop.exe` runs the app without installing it. A `--debug` build is quicker to make but opens a console window beside the app.
3. **Set it up.** As on the Mac (step 4 above). The secrets go to the Windows Credential Manager.

Good to know:

| Situation | What to do |
| --- | --- |
| Where the app is | In the notification area of the taskbar (it may be under the "^" arrow). A click opens the chat; the right button opens the menu. Closing the window leaves the app there |
| Where its files are | The data in `%APPDATA%\ANOMANDER`, the log in `%LOCALAPPDATA%\dev.anomander.desktop\logs\anomander.log` |
| You moved or deleted this checkout | Build again, as on the Mac |
| Checking it by hand | [`docs/windows-check.md`](docs/windows-check.md) lists what to try |

## Connecting a model

ANOMANDER reaches its model through [pi-ai](https://github.com/earendil-works/pi), either way:

- **An API key** in `.env`, in the provider's own variable (for example `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`). This is the only way for providers without a subscription login, such as opencode, Gemini or DeepSeek.
- **Your subscription**: ChatGPT or Kimi Code. Send `/login` to the bot and follow the link, or run `pnpm run login` in a terminal on the server. `/logout` or `pnpm run logout <provider>` disconnects it. A login takes precedence over that provider's API key. In the Mac app, connect it from the Subscriptions screen instead: the app keeps it in the Keychain (DK-15).

Logins are stored in the file at `ANOMANDER_AUTH_PATH` (default `./data/auth.json`), readable only by its owner and never committed. See [`packages/daemon/README.md`](packages/daemon/README.md#model-login-r-27).

Each provider sets its own terms for using a subscription outside its own apps. Check them before connecting an account.

## Documentation

The documentation lives in `docs/`, beside each package's README:

| File | Contents |
| --- | --- |
| `README.md` (this file) | Status, how it's built, vision, principles, open source and how to run it |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | How to work on it, the checks, and how a release is cut |
| [`PRD.md`](PRD.md) | Product requirements, ready to use with Gentle AI and its ODD workflow |
| [`docs/ontology.md`](docs/ontology.md) | The classes, who owns each truth, provenance and lifecycle |
| [`docs/authority.md`](docs/authority.md) | Authority levels, capabilities and operations |
| [`docs/workflows/expenses.md`](docs/workflows/expenses.md) | The full cycle of the first matter |
| [`docs/data-model.md`](docs/data-model.md) | The SQLite schema and the views readers use |
| [`docs/stack.md`](docs/stack.md) | Stack, repository layout, tests, Docker and providers |
| [`docs/decisions.md`](docs/decisions.md) | What is out of scope, the size of the ontology and the decisions taken |
| [`docs/capabilities.md`](docs/capabilities.md) | How a capability is added, and what the Mac app can do on its own routes |
| [`docs/desktop-prd.md`](docs/desktop-prd.md) | The desktop app (M6): requirements DK-1 to DK-25 |
| [`docs/windows-check.md`](docs/windows-check.md) | What to try by hand on Windows |
| [`docs/read-access-prd.md`](docs/read-access-prd.md) | The read API for other applications (M5b) |
| [`apps/desktop/README.md`](apps/desktop/README.md) | How the desktop app is built and what it guarantees |
| [`apps/telegram/README.md`](apps/telegram/README.md) | The Telegram bot and its fake API for tests |
| [`packages/core/README.md`](packages/core/README.md) | Ontology, truth and authority as pure functions |
| [`packages/protocol/README.md`](packages/protocol/README.md) | What the daemon and its front doors share |
| [`packages/daemon/README.md`](packages/daemon/README.md) | How the daemon is built and configured |
