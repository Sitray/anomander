# PRD: ANOMANDER

> **A personal assistant that understands your world, knows what is true, knows what it may do, and carries a matter to a verifiable result.**

| | |
| --- | --- |
| Version | 0.2.0-draft |
| Author | Eric Marès |
| Date | 2026-10-30 |
| Status | Draft, in implementation (M0 to M6 built, §17) |
| License | MIT |
| Repository | Public monorepo, `Sitray/anomander` |

---

## 0. How to use this PRD with Gentle AI

This document is the product source of truth. Requirements are numbered (`R-#`) and user-facing strings are quoted verbatim in §12 so they can be copied as-is into ODD feature documents.

- Each milestone in §17 is one substantial feature. Under ODD, the agent creates `odd/tasks/<feature-name>.md` for it before the first source write. Feature documents are working notes: `odd/` is git-ignored and never published. Suggested feature names are listed in §18.
- In each feature document, `## Specs` should quote the relevant `R-#` requirements, their acceptance criteria and the §12 strings verbatim. Do not paraphrase them.
- The design rationale lives in `docs/`, written from §5 to §11 of this PRD. If this PRD and `docs/` disagree, this PRD wins until `docs/` is updated in the same change.
- Test-first applies: every `R-#` has acceptance criteria that can be turned into a RED test.

---

## 1. Problem statement

AI assistants can talk about anything, but they do not know what is true about their user, and they do not know what they are allowed to do.

- **They mix kinds of truth.** What the user said, what a document claims, what the model guessed and what was verified all end up in the same "memory". After a few months nobody can tell which facts are reliable.
- **They confuse confidence with permission.** A model that is "very sure" acts as if it were authorized.
- **Tools define the system.** With a vector database everything becomes "memory"; with a task app everything becomes "tasks"; with MCP servers the available tools decide what the assistant is. Change the model and the assistant loses its identity, memory and rules: it was a wrapper around an LLM.

## 2. Vision

ANOMANDER is a personal assistant you can talk to about almost anything and that understands you. "Understanding" has three layers, each built differently:

| Layer | What it means | Where it comes from |
| --- | --- | --- |
| Converse | Talk about any topic: questions, explanations, ideas | The model, from day one |
| Know me | Know who I am, what I want and what I told it, separating what I said from what it inferred | The ontology and a truth store with epistemic modes |
| Act for me | Carry matters to a verifiable result, within the permissions I grant | Capabilities and permissions, one matter at a time |

Design direction, never reversed: **world and ontology → truth and authority → capabilities and operations → providers → concrete apps, APIs and models.**

The first version delegates **one matter end to end: keeping track of my expenses.** I send a receipt photo (or write "23 € cena") and ANOMANDER understands it, organizes it and records it without me administering anything. Starting with one matter limits what it does, not what you can talk to it about.

## 3. Target users

- **Primary:** the principal, the single person an ANOMANDER installation serves. Telegram is the first channel; the Mac app (M6, `docs/desktop-prd.md`) is the second.
- **Secondary:** developers who self-host their own ANOMANDER from the open-source repository. One installation serves exactly one principal.

## 4. Goals and non-goals

### Goals (v1)

- G1. Register expenses from text messages and receipt photos sent over Telegram, with every stored fact carrying its epistemic mode and provenance.
- G2. Ask the principal only when a receipt does not check out, a merchant is new, or a decision is required.
- G3. Expose supermarket purchases (product, quantity, price, merchant, date) with the mode of each expense, through a stable read-only view for the "app of apps" dashboard.
- G4. Send a weekly summary whose figures are computed by code and traceable to each expense.
- G5. Keep the model replaceable: switching between API, subscription and local models requires configuration only.
- G6. Answer open conversation from day one.
- G7. Remember the lasting facts the principal tells it in open conversation, each with its mode and provenance, use them only to converse, and forget them for real when asked.

### Non-goals (v1)

- Multi-user installations.
- Moving money: payments, transfers or any banking write access. These operations do not exist.
- Price tracking, subscriptions, budgets, bank connections, web dashboard and voice (later matters). The Mac app, a look at the screen and acting on the computer one allowed step at a time came after v1, in M6 (`docs/desktop-prd.md` DK-9, DK-10).
- Storing receipt images beyond what R-8 allows.
- Reading PDFs, voice notes or any input other than text and images (R-20).
- External read access to the ledger from other applications. It came after the Telegram bot, as the read API of M5b (`docs/read-access-prd.md`); an MCP server for AI assistants is still later.

## 5. Design principles

1. **The model is a processor, not the system.** Claude, Gemini, DeepSeek or a local model are replaceable. Identity, memory and rules live outside them.
2. **Every assertion carries its epistemic mode.** Observed, declared, inferred and confirmed never mix. An inference does not become a fact because it was stored.
3. **Capability is not permission.** Being technically able to do something does not authorize doing it. Authority comes from the principal, never from the model's confidence.
4. **Apps implement capabilities; they do not define them.** "Send a Telegram message" does not exist in the ontology; "notify the principal" does, and Telegram is one way to do it.
5. **Only what deserves to survive survives.** Execution context dies with the execution; what is kept has a reason and an expiry.
6. **Minimum sufficient.** Each class exists because the workflow needs it. Infrastructure is added only when a real matter requires it. One process and one SQLite file are enough for v1.

## 6. Ontology

26 classes in six layers. 16 are **data** (persisted); 10 are **vocabulary** (design concepts, not tables).

| Layer | Class | Meaning | In the expenses workflow | Kind |
| --- | --- | --- | --- | --- |
| World | Principal | The person ANOMANDER serves; the only source of authority | Me | Data |
| World | External entity | Something outside ANOMANDER that acts or informs: a merchant, a bank, another person | Mercadona | Data |
| World | Document | An object containing someone else's claims; not true by itself | A receipt photo | Data |
| World | Expense | An economic fact: I paid an amount to someone on a date | 23,40 € at Mercadona on 29 October | Data |
| World | Purchase line | A product within an expense: name as printed, quantity, amount | "LECHE ENTERA 1L × 2, 1,78 €" | Data |
| World | Category | A class of expense in my own scheme, defined by me | Supermercado, restaurantes | Data |
| Truth | Assertion | A statement that something is so at a point in time, with its mode | "The receipt total is 23,40 €" | Vocabulary |
| Truth | Observation | An assertion recorded directly from a source, uninterpreted | "Received this image at 21:05" | Data |
| Truth | Declaration | An assertion someone made; worth what its author is worth | "23 € cena" | Data |
| Truth | Inference | An assertion produced by a processor, with basis and confidence | "Total is 23,40 €", read from the photo | Data |
| Truth | Confirmation | An act that validates an assertion: by the principal, or by a deterministic check that corroborates it | "Yes, that's right"; lines sum to the total | Data |
| Truth | Source | Where an assertion came from, with its reliability | My message; the receipt | Vocabulary (a field) |
| Work | Goal | A state of the world the principal wants | Know what I spend each month | Vocabulary |
| Work | Preference | A lasting constraint on how to reach it | Weekly summary on Sundays | Vocabulary |
| Work | Matter | A goal delegated to ANOMANDER, with its own state; the unit of delegation | "Keep my expenses" | Data |
| Work | Pending decision | A question only the principal can answer | "Is the total 23,40 € or 28,40 €?" | Data |
| Knowledge | Policy | A rule declared by the principal about how ANOMANDER behaves | "Mercadona is always supermercado" | Data |
| Knowledge | Pattern | An inferred generalization; a proposal until the principal turns it into a policy | "You always file Mercadona as supermercado" | Vocabulary (v1) |
| Operations | Capability | A kind of thing ANOMANDER can do, without naming how | Read a document | Vocabulary (code) |
| Operations | Permission | A grant from the principal: capability, scope, conditions, limits, expiry | Register without asking if lines sum to the total | Data |
| Operations | Proposal | An action ANOMANDER wants to take and has not taken | "Register 23,40 € at Mercadona as supermercado" | Data |
| Operations | Action | An executed operation, with who authorized it | The registered expense | Data |
| Runtime | Execution | One cycle with a start and an end | Processing one receipt | Vocabulary |
| Runtime | Working context | What matters only during an execution; dies with it | Raw extracted text, intermediate reasoning | Vocabulary |
| Runtime | Processor | Code or a model that transforms information; produces only inferences and proposals | A vision model reading the receipt | Vocabulary |
| Runtime | Provider | A concrete implementation of a capability | Telegram; the vision model | Vocabulary |

There is no "Result" class: the result of an action is an **observation** about that action. There is no "Memory" class: memory is the set of assertions and policies that survive, each with its mode and expiry.

**Key insight for this matter:** a receipt is not an expense. It is a document that *claims* an expense happened. What ANOMANDER extracts from it is inference until something confirms it.

## 7. Truth and provenance

### 7.1 Who owns each truth

| Class | Principal | External source | Deterministic code | Processor (LLM) |
| --- | --- | --- | --- | --- |
| Observation | Does not create | Originates | Records | Never |
| Declaration | Creates | Creates (as a third party) | Records | Never on anyone's behalf |
| Inference | May refute | No | May produce (calculations) | Produces |
| Confirmation | Gives | Only with authority over that datum | Corroborates (checks) | Never |
| Goal, preference, policy | Creates, changes, retires | No | Stores | Only proposes |
| Matter | Opens and closes | No | Tracks state | Proposes state changes |
| Pending decision | Answers | No | Raises | Formulates |
| Permission | Grants, limits, revokes | No | Checks | Never, not even for itself |
| Action | Authorizes (or a permission covers it) | No | Executes and verifies | Proposes |

Rules:

1. **The LLM does not observe.** The receipt photo is an observation; the total the model reads from it is an inference, however confident.
2. **An inference is promoted in exactly two ways:** the principal confirms it, or a deterministic check corroborates it (lines sum to the total, the date is valid). Storing it changes nothing.
3. **Nobody grants authority to themselves.** Neither the LLM nor code creates permissions; they only check them.
4. **On my own expenses, my declaration rules.** If I write "23 € cena", the amount is mine and needs no further proof. The category is still an inference unless I state it or a policy of mine yields it.

### 7.2 Required provenance fields

Every stored assertion has: **mode** (observed, declared, inferred, confirmed), **actor** (principal, source, code, processor), **source**, **valid_at** (when it was true), **basis** and **confidence** (for inferences), **expires_at**, and **status** (current, confirmed, refuted, expired). Without these fields an assertion is not stored.

**How a confirmation is stored.** A confirmation is a new assertion with mode `confirmed` and `confirms_id` pointing at the assertion it validates; the validated assertion's `status` becomes `confirmed`. Its actor says who confirmed it:

- `principal`: the principal confirmed it (for example, pressing "Apuntar").
- `code`: a deterministic check corroborated it. `basis_json` names the checks that passed, for example `{"checks": ["lines_sum_to_total", "valid_date", "no_duplicate"]}`.

A corroboration is therefore a confirmation by code. The word "corroborated" exists only as an expense `mode`, meaning every inference behind the expense was confirmed by code and none by the principal. Once the principal corrects such an expense (R-7 AC6, AC7) it rests on their word too, so its `mode` becomes `confirmed`, as a pending receipt they correct is (R-7 AC2); undoing that correction (R-7 AC9) makes it `corroborated` again (decided by the principal on 2026-11-26, backlog B63).

### 7.3 Lifecycles

- **Assertion:** born in its mode. An inference can become confirmed, refuted or expired. It never changes mode silently. Corrections create a new assertion that supersedes the old one.
- **Matter:** open → active → waiting (on a pending decision) → resolved or abandoned. Only the principal opens and closes it. Matters do not expire in v1.
- **Permission:** granted → active → revoked or expired. Revocable at any time.
- **Action:** see §8.2.

## 8. Authority

### 8.1 Levels

| Level | Allows | Who decides each case | Examples |
| --- | --- | --- | --- |
| Free | Read, observe, infer, propose | Nobody: nothing outside ANOMANDER changes | Read the receipt; propose a category |
| With permission | Actions covered by an active permission, within its limits | Code checks the permission | Register an expense whose lines sum to its total; send the weekly summary the principal turned on |
| With confirmation | Change or delete something of mine, contact third parties, any action no permission covers | The principal, case by case | Register a receipt that does not add up; correct or delete an expense |
| Forbidden | Move money, grant permissions, act on my behalf towards others | Nobody: the operation does not exist | Pay, transfer, complain to a merchant |

**Confidence is not permission.** Confidence answers "is it true?"; permission answers "may you do it?". That is why the starting permission does not say "if you are sure" but "if the lines sum to the total": a condition code can check. Confidence decides whether ANOMANDER proposes; permission decides whether it acts. Forbidden operations are not rules the model must respect: they do not exist.

### 8.2 Action lifecycle

```mermaid
flowchart LR
    P[Proposal] --> A{Authorized?}
    A -->|covered by permission| E[Execute]
    A -->|no permission| Q[Ask the principal]
    Q -->|approve| E
    Q -->|reject| D[Discarded]
    E --> V[Verify]
    V -->|observation| O[See what happened]
    O --> K[Keep what is useful]
```

The authority check is code, never a model step. Verifying means observing what actually happened, not assuming the action worked.

## 9. Capabilities and operations

| Capability | Operation | Input | Output | Level |
| --- | --- | --- | --- | --- |
| Understand the principal | Interpret a message | My text ("23 € cena") | The literal declaration, plus proposed amount, merchant and category | Free |
| Read documents | Extract receipt data | A receipt photo | Inferences: merchant, date, lines, total, payment method | Free |
| Classify expenses | Assign a category | A proposed expense, my categories, my policies | Category: derived from a policy or inferred | Free |
| Consult the principal | Raise a decision | A question and its options | Pending decision; my answer returns as a declaration or confirmation | Free |
| Register expenses | Register, correct or delete an expense | A proposal | The expense in my ledger, with mode and provenance | Register: with permission if it checks out, else with confirmation. Correct and delete: with confirmation |
| Inform the principal | Send a summary or notice | Expenses for a period | Action, then an observation of delivery | With permission |
| Keep reminders and tasks | Create, send, list, complete or cancel a reminder or task | My text ("recuérdame mañana llamar a mamá") | The reminder or task, with the declaration it rests on; reminders sent when due | Create, complete, list and send: free on my request. Cancel: with confirmation |
| Manage matters | Open, pause or close a matter | My declaration or an ANOMANDER proposal | Matter state change | With confirmation if ANOMANDER proposes it |

Internal deterministic operations (not capabilities, nobody requests them): **check consistency**, **check authority**, **retain** (decide what survives an execution).

## 10. First workflow: keeping my expenses

Example: I send a Mercadona receipt photo over Telegram. A text message such as "23 € cena" follows a shorter path: the processor interprets the text (step 2), code checks that the amount it extracted appears literally in my message (R-2 AC6), and the receipt checks of step 3 do not apply, because the amount is my declaration.

| Step | What happens | What is created or changed | Who decides |
| --- | --- | --- | --- |
| 1. Observe | The photo arrives | Observation: the image, source "principal message", time | Nobody |
| 2. Interpret | The processor reads the receipt | Inferences: merchant, date, lines, total, payment method, with basis | Processor (proposes) |
| 3. Check consistency | Code sums the lines, validates the date, looks for duplicates | If all checks pass, inferences are corroborated; otherwise the failing check is recorded | Code |
| 4. Relate to my state | Looks up a policy for the merchant; otherwise infers the category | Category from a policy, or inferred | Code and processor |
| 5. Decide | Proposes registering the expense | Proposal | Processor (proposes) |
| 6. Check authority | Does the "register if it checks out" permission cover it? | If it checks out and the category comes from a policy: authorized action. Otherwise: pending decision with buttons | Code; the principal if needed |
| 7. Act | Registers the expense and its lines | Executed action; current expense with provenance | Code |
| 8. Verify | Reads the record back and replies with what was recorded | Observation about the action; confirmation message | Code |
| 9. Retain | Decides what survives | See below | Code |
| 10. Inform (Sundays) | Summarizes the week by category | Action under permission; totals computed by code, the model only writes the text | Code and processor |

**Survives:** the expense with its mode and provenance; its purchase lines (they feed the supermarket dashboard); my declarations, confirmations and corrections (a correction refutes the earlier inference, it does not delete it); inferences that ended in a registered expense (others expire after 30 days); a proposed pattern, if any, marked as a proposal.

**Dies:** the receipt photo (deleted as soon as data is extracted), raw extracted text, intermediate reasoning and any unused inference. Without the photo a misread receipt cannot be re-read; this is an accepted trade-off.

**Success test:** I send the photo and do nothing else. ANOMANDER only asks when the receipt does not add up or the merchant is new, and on Sunday I get a summary whose figures I can trace to each receipt.

## 11. Functional requirements

Initial configuration, decided by the principal:

- Starting permission: **register without asking if the lines sum to the total and the category comes from one of my policies.**
- Initial categories: **supermercado** and **restaurantes**. Anything else is stored without a category until the principal creates one (R-18).
- Receipt images are not stored.
- Bot language: Spanish (`es-ES`) or English, chosen by `ANOMANDER_LOCALE` (`es` by default; the desktop app sets it from the system's language). All user-facing strings live in one module, with one table per language (`packages/protocol/src/strings.ts`).

### R-1 Principal-only access
The bot processes messages only from the principal, in a private chat.
- AC1: A message is processed only when the chat type is `private` and both the chat ID and the sender's user ID equal `ANOMANDER_PRINCIPAL_CHAT_ID`. Any other message, including the principal's messages in a group, gets no reply and creates no rows in any table.
- AC2: The ignored message is logged with its chat ID and sender ID at `warn` level.

### R-2 Text expense
A message stating an amount registers a declared expense. The processor interprets the text; code checks the amount against the literal message.
- AC1: "23 € cena" creates an expense with `total_cents = 2300`, `mode = 'declared'`, `document_id = NULL`, and a `declared` assertion for the amount with actor `principal`.
- AC2: Registering what the principal declared is authorized by the principal's own message; no permission lookup is required for the amount.
- AC3: If the category comes from a policy or the principal states it, `category_basis` is `'policy'` or `'declared'`; otherwise it is `'inferred'` and the category must be one of the existing categories or `NULL`.
- AC4: The reply follows string S-1 (or S-2 when there is no merchant), phrased as in R-21.
- AC5: Amounts written as `23`, `23,40`, `23.40`, `23€`, `23 €` and `€23` are understood, and so are amounts grouped in thousands with a dot, a comma or a space, with the other mark before the decimals: `1.200`, `1,200`, `1 200`, `1.200,50` and `1,200.50`. These forms are the contract test cases for the text interpreter (recorded responses) and the inputs of the AC6 check.
- AC6: The processor returns the amount, and optionally the merchant, date and category, as inferences. Code accepts the amount only if it equals one of the amounts written literally in the message, normalized with the AC5 forms. Otherwise no expense is created and the reply is S-16.
- AC7: The date is today in `TZ` unless the message names another one ("ayer", "el lunes"), which the processor infers. A date later than today is rejected as in R-4 AC2: no expense is created and the reply is S-21.

### R-3 Receipt photo
A photo is read by the document processor and becomes a proposal.
- AC1: A `documents` row of kind `'receipt'` and an `observed` assertion for the received images are created.
- AC2: The processor returns merchant, date, lines (name, quantity, amount) and total as `inferred` assertions with `basis_json` and `confidence`. Processor output is validated with Zod; invalid output counts as unreadable.
- AC3: If the receipt cannot be read, the reply is S-5 and no expense is created.
- AC4: An album (several photos with the same Telegram `media_group_id`) is one receipt with several images, read together in one processor call. The Telegram front door collects the album's photos for 2 seconds after the first one arrives and hands them to the daemon as one receipt.
- AC5: A caption on the photo is a declaration of the principal, sent to the processor with the images. A category or merchant stated in it has `category_basis = 'declared'` and wins over the receipt.

### R-4 Consistency checks
Code checks every proposed receipt expense.
- AC1: Lines must sum exactly to the total in cents.
- AC2: The date must be a valid date not later than today in the configured time zone.
- AC3: A duplicate is an existing current expense with the same merchant, date and total.
- AC4: When AC1 and AC2 pass and AC3 finds nothing, code creates one `confirmed` assertion with actor `code` for each extracted inference (§7.2), each inference's `status` becomes `confirmed`, and the expense `mode` is `'corroborated'`.
- AC5: Property test: for any generated list of lines and total, the check accepts if and only if the lines sum to the total.

### R-5 Categorization
- AC1: An active policy for the merchant yields its category with `category_basis = 'policy'`.
- AC2: Without a policy, the processor may infer one of the existing categories (`category_basis = 'inferred'`) or none.
- AC3: The processor can never create a category.

### R-6 Authority check
- AC1: A receipt expense that passed R-4 and has `category_basis = 'policy'` is registered without asking, with `actions.authorized_by = 'permission:<id>'`.
- AC2: Any other receipt expense creates a pending decision. Lines that do not add up use S-3; a duplicate uses S-4; a new merchant or an inferred category uses S-6; a date after today uses S-33.
- AC3: Buttons are exactly "Apuntar", "Corregir" and "Descartar" (S-4 uses only "Apuntar" and "Descartar").
- AC4: "Apuntar" registers with `authorized_by = 'principal'` and a `confirmed` assertion. "Descartar" marks the proposal `rejected`, refutes the pending expense so no current expense remains, and replies S-23.
- AC5: The authority check is a pure function in `packages/core` with unit tests for every level in §8.1.

### R-7 Corrections
- AC1: "Corregir" replies with S-7 and waits for the principal's text.
- AC2: A correction creates a `declared` assertion with `supersedes_id` pointing at the corrected one, marks the old one `refuted`, updates the expense, and replies with S-8, or S-102 when the expense has no merchant (a receipt as well as a text expense). It may change the total, the merchant, the category or the date. The processor resolves a named date against today in `TZ`; code keeps it only if the words it rests on are in the message and it is not after today, and otherwise ignores it like any value not written.
- AC3: No row in `assertions` is ever updated except `status`, or deleted. SQLite triggers enforce it (§13): any other update or any delete aborts with an error, and an integration test proves both.
- AC4: The reply S-1 or S-2 of a text expense (R-2) carries the buttons "Deshacer" and "Corregir", in Telegram and in the desktop app: an `amend_expense` proposal, `asked` in the "Keep my expenses" matter, and its pending decision. When S-15 is asked with the reply (R-18 AC3), the message carries the S-15 buttons first, then these two, and a Telegram reply to it is a correction of the expense (R-17 AC2). (Added on 2026-11-24, backlog B20: "Deshacer / Corregir" on the reply.)
- AC5: "Deshacer" takes the expense out of the ledger as "Descartar" does (R-6 AC4): the expense becomes `refuted`, so it leaves the `gastos` view, nothing is deleted, the proposal is `executed` by an action with `authorized_by = 'principal'`, the decision is `answered`, and the reply is S-100, or S-101 when the expense has no merchant, verbatim; its delivery verifies the action (R-9 AC2).
- AC6: "Corregir" replies S-7 and waits for the principal's text, as AC1. The text is a correction as in AC2 of the current expense: the principal's `declared` assertion is the one superseded, and the inference it stood with is refuted too; the proposal is `executed` by an action with `authorized_by = 'principal'`, and the reply is S-8, or S-102 when the expense has no merchant. On a registered receipt, the `confirmed` assertions "Apuntar" wrote (R-6 AC4) for an inference the correction refutes are refuted too, so each corrected value has exactly one current assertion, the new `declared` one; this holds for a correction typed as in AC7 as well, from either front door (added on 2026-11-25 with desktop PRD DK-17 AC6). A `corroborated` expense corrected this way, or as in AC7, becomes `confirmed` (§7.2); a `declared` or `confirmed` one keeps its mode (decided by the principal on 2026-11-26, backlog B63: "Pasa a confirmed").
- AC7: A correction typed without "Corregir" ("no eran 23, eran 32", "cámbialo a restaurantes") is classified by the processor as `expense_correct` (R-17 AC5). Code gives the processor the current expenses registered in the last 30 minutes (the time of the recent turns, R-16 AC3), at most 5, newest first, each with its id; the processor only points at one of those ids and at the new values, each with the words of the message it rests on. Code keeps the id only if it was given, and each value only if its quote is in the message and it passes the checks of AC2; then it writes the correction as in AC6, with its own `amend_expense` proposal, `executed`. With no expense given the reply is S-104; with no id, or one not given, S-103; with no value left, S-7. Nothing is guessed. (Assumption: the 30 minutes and the 5 expenses.)
- AC8: The buttons of AC4 answer S-19 and change nothing once their decision is answered, once it expired (R-19 AC2, 7 days), and once the expense was undone or corrected another way (AC7): such a correction leaves the decision `expired` and its proposal `rejected`. The expense itself can still be undone or corrected after that, of any age, from its row in the desktop app's "Gastos" (desktop PRD DK-17 AC6; backlog B63).
- AC9: The reply S-8 or S-102 to a correction of a registered expense (AC6, AC7, desktop PRD DK-17 AC6, or a Telegram reply to an earlier S-8 or S-102, also one whose "Deshacer" was used, which corrects the same expense again as R-17 AC2 says, within 7 days) carries the button "Deshacer", in Telegram and in the desktop app: an `amend_expense` proposal, `asked`, whose payload keeps what the correction changed as it was right before it, and its pending decision. "Deshacer" puts the expense back as it was right before that correction: each value the correction changed (total, merchant, date, and the category with its `category_basis`; a correction never changes the currency) takes its previous value, and so does the expense's `mode` when the correction made a `corroborated` expense `confirmed` (AC6; a "Deshacer" stored before B63 keeps no mode and leaves it as it is), the correction's `declared` assertions become `refuted` and the assertions it refuted take back their status, so nothing is deleted (AC3); the expense stays current, the proposal is `executed` by an action with `authorized_by = 'principal'`, the decision is `answered`, and the reply is S-105, or S-106 when the expense has no merchant, verbatim; its delivery verifies the action (R-9 AC2). The button answers S-19 and changes nothing as in AC8: once used, once expired, once the expense was undone, once a newer correction of the expense was written, and once any value it would put back (`mode` included) differs from the one the correction left, which the payload keeps beside them (B79; a "Deshacer" stored before B79 is checked by its declarations only). So only the newest correction can be undone, and undoing it does not reopen the older one's button. Using "Deshacer" also withdraws the S-12 that correction led to (R-13 AC2), the one sent after its reply, whose proposal's `basis_json` names the "Deshacer" proposal as `led_by_proposal_id`: it is closed as AC8 closes a question, so a late answer to it gets S-19 and stores no rule; every other pattern offer stays open, also one that counts the expense but that another registration or correction led to, and one stored before this link (B79, decided by the principal on 2026-11-26: "Se retira"). After a correction, the "Deshacer" under S-1 or S-2 keeps answering S-19 (AC8), and a row's "Deshacer" in "Gastos" still takes the expense out (DK-17 AC6). The correction of a pending receipt (AC2) is what registers it, so its reply carries no "Deshacer". (Added on 2026-11-25, backlog B60; the principal: "Volver a lo anterior" — "La respuesta a la corrección trae "Deshacer", que deja el gasto como estaba antes de corregirlo (por ejemplo, otra vez 12). El gasto sigue anotado.")

### R-8 Image retention
- AC1: The images are deleted from disk as soon as extraction finishes (successfully or not), `documents.status` leaves `'queued'` and `documents.image_deleted_at` is set.
- AC2: Exception: if the daily AI budget is exhausted (R-12), the document stays `'queued'` with its images on disk and `keep_until` set to 24 hours after `received_at`.
- AC3: If a queued receipt is still unread 1 hour before `keep_until`, the principal receives S-13 with buttons "Sí" and "No".
- AC4: "Sí" extends `keep_until` until the receipt is read, up to 7 days after `received_at`, and replies S-24 with that last day. "No", or no answer, leaves `keep_until` as it is; "No" replies S-25.
- AC5: When `keep_until` passes with the receipt still unread, the retention job (R-19) deletes the images, sets `documents.status = 'discarded'` and sends S-14. A receipt is never deleted unread without telling the principal.

### R-9 Verification reply
- AC1: After registering, code reads the expense back from the database and builds the reply from the stored row, not from the proposal.
- AC2: The reply follows S-1 or S-2 (R-21), and its delivery is recorded as an observation linked to the action (`verification_assertion_id`).

### R-10 Weekly summary
- AC1: Sent on Sundays at the time set by `ANOMANDER_WEEKLY_SUMMARY_CRON` (default `0 20 * * 0`) in `TZ` (default `Europe/Madrid`).
- AC2: Totals per category and the number of expenses pending confirmation are computed in code, and S-9 is sent verbatim (R-21 AC3). `{pendientes}` counts the expenses whose status is `pending` when the summary is sent, whatever their week.
- AC3: The message follows S-9; every figure in it equals the sum of the corresponding rows.
- AC4: `{desglose}` lists every existing category as `{Categoria} {importe}`, joined by ` · `, sorted by amount from highest to lowest, with `Sin clasificar {importe}` always last. Categories with no expenses that week show `0,00 €`: zero in the first currency of the week's total (the principal's when it holds any), or in the principal's when the week has no expense, so a week of euros never shows `0,00 US$` beside them (B78).
- AC5: The summary is off by default and exists only when the principal asks for it; ANOMANDER never offers it. At the time of AC1, S-9 is sent only while a permission with operation `send_weekly_summary` is in force; otherwise nothing is sent.
- AC6: A message such as "mándame el resumen semanal" asks S-74 with `Sí` and `No`. `Sí` grants the `send_weekly_summary` permission with `conditions_json` `{}` and replies S-75; `No` grants nothing and replies S-55. ANOMANDER never grants this permission itself (§8.1). When it is already in force, S-76 is replied and nothing is asked. A new S-74 closes any earlier one still unanswered. It is the third capability (R-24).
- AC7: A message such as "deja de mandarme el resumen semanal" revokes the permission at once, without buttons, and replies S-77, or S-78 when none is in force.
- AC8: A summary the principal does not call weekly ("semanal", "de la semana", "del domingo") is the morning digest (R-26) (assumption), so "deja de mandarme el resumen" keeps meaning the morning one.

### R-11 Supermarket view
- AC1: The view `supermarket_purchases` returns exactly the columns `producto`, `cantidad`, `precio_cents`, `comercio`, `fecha` and `modo`, for current expenses in the category `supermercado`.
- AC2: A newly registered supermarket expense appears in the view with no further action.

### R-12 Daily AI budget
- AC1: `ANOMANDER_DAILY_AI_CALL_LIMIT` caps processor calls per day (default 200).
- AC2: When the cap is reached, the processor is not called, the receipt is queued (R-8 AC2), and the principal receives S-10 once that day.
- AC3: When the day changes in `TZ`, queued receipts are processed in arrival order, counting against the new day's cap.
- AC4: When the cap is reached, a principal text that needs the processor (an expense, a conversation or a correction) is not interpreted, nothing is stored, and the reply is S-26.

### R-13 Policies
- AC1: A message such as "Mercadona es supermercado" proposes a policy; it is stored only after the principal confirms with S-11. "Sí" to S-11 or S-12 replies S-38 and "No" replies S-35. A rule already active is not asked again: the reply is S-39.
- AC2: A pattern is noticed by code, not by the processor: when a merchant without a policy has 3 current expenses with the same category, and the principal confirmed or declared that category, code offers it as a proposal with S-12, where `{patron}` is `{comercio} siempre es {categoria}`. It never becomes a policy without confirmation, and a pattern the principal rejected is never offered again. An S-12 that a correction led to, which names that correction's "Deshacer" proposal in its basis, is withdrawn when that "Deshacer" is used (R-7 AC9): its decision `expired` and its proposal `rejected`, so a late answer gets S-19 and no rule is stored; it is no rejection by the principal, so the pattern may be offered again (B79).

### R-14 Processor isolation
- AC1: The processor never writes to the database. It returns inferences and proposals; only deterministic code persists rows: `packages/core` decides, and the daemon stores what it decided.
- AC2: Any processor output claiming mode `observed`, `declared` or `confirmed` is rejected and logged. The log names only the reason and the predicate, never the item: it can quote the message, the receipt or the correction.
- AC3: The processor is called through `@earendil-works/pi-ai` (`complete()` with text and image content) and never executes anything: no shell, no file system, no payments, transfers, permissions or deleting data. A processor call passes no tools, with one exception: a task with connections (`docs/desktop-prd.md` DK-11), which passes the tools of the servers the principal connected. There the processor only asks for a call; code decides whether it runs, behind the principal's permission, and makes it. Tests assert that every other processor call passes no tools.

### R-15 Replaceable providers
- AC1: The model is chosen with `ANOMANDER_MODEL` and `ANOMANDER_VISION_MODEL` (provider-qualified IDs such as `openai/gpt-…` or a local `ollama/…` entry); changing them requires no code change. If either is unset or names a model pi-ai does not know, the daemon still starts and guides the principal (R-28).
- AC2: `packages/core` imports nothing from `packages/daemon`, any app, or any provider SDK. A boundary test enforces it.
- AC3: Besides an API key, a provider can be reached with the principal's subscription through its login (R-27). A stored login takes precedence over that provider's API key, as pi-ai resolves it.

### R-16 Open conversation
- AC1: A message that is not an expense, a policy or an answer to a pending decision gets a conversational reply.
- AC2: Open conversation persists nothing except the memories of R-23 and the stored conversation of AC3 (changed by the principal on 2026-11-24: "Sobretodo esta la conversación se pierde al cerrar la ventana es importante. Debemos guardar la conversacion y recordar al usuariow").
- AC3: The text interpreter receives the recent turns of the conversation, oldest first, at most the last 10 and none older than 30 minutes. A turn is each principal text, receipt (as `[foto de ticket]` and its caption) or button press (as `[botón: {opción}]`) with the reply that was sent, and each message sent to the principal unasked. Every turn is stored in the local database as the conversation, from both front doors (desktop PRD DK-16), so the turns survive a restart and the desktop app shows the conversation again; the interpreter still receives only the turns above. No image is stored, nor a text pasted for a login (R-27 AC3). The stored conversation is never logged, is kept 90 days, and is erased for real, as R-23 AC7 erases, on "Borrar conversación" in the desktop app, on a confirmed forget (R-23 AC6) and on a confirmed erase of the history (DK-14 AC4); the turns go with it. "Olvidar" on one memory or action in the desktop app's "Memoria" erases only the turns that say it (desktop PRD DK-18). A replaced memory (R-23 AC3) erases only the turns where the principal said it, matched as whole words (changed by the principal on 2026-11-24: "Sobretodo esta la conversación se pierde al cerrar la ventana es importante. Debemos guardar la conversacion y recordar al usuariow"). What ANOMANDER did (looks at the screen, tasks on the computer, tasks with connections) is kept apart, in the local history of desktop PRD DK-14, which survives a restart and can be erased (changed by the principal on 2026-11-20: "si, me gustaria ya que esto es algo que la gente tendrá en su local").

### R-17 Message routing
Every incoming message has exactly one destination, decided by code in this order.
- AC1: A button press carries its pending decision ID in the callback data and goes to that decision. If the decision is not `open` or `awaiting_text`, the reply is S-19 and nothing changes.
- AC2: A text sent as a Telegram reply to a decision's message is a correction for that decision (R-7). A reply that corrects nothing gets S-7 and the decision stays as it was: only "Corregir" makes it `awaiting_text` (R-7 AC1), so an `open` decision stays `open` and the next text is routed as usual. A reply to an S-8 or S-102 whose "Deshacer" (R-7 AC9) was already used corrects that expense again too, while it is still current, and never goes to the processor (B79, decided by the principal on 2026-11-26: "Corrige el gasto"), for as long as an unused "Deshacer" would stay open: 7 days after its decision's `created_at` (R-19 AC2); after them it corrects nothing and is routed as any other text (AC5), as a reply to an expired one is, while the expense can still be corrected from its row in "Gastos" (B85, decided by the principal on 2026-11-28: "7 días, igual"); a reply to an S-1 or S-2 whose expense was taken out, by its "Deshacer" or by a row's in "Gastos", is routed as any other text (AC5).
- AC3: Otherwise, if a decision is `awaiting_text`, the text is a correction for it. At most one decision is `awaiting_text` at a time: pressing "Corregir" on another decision moves it back to `open`.
- AC4: Photos and image files always start a new receipt (R-3) and never answer a decision, even while one is `awaiting_text`.
- AC5: Any other text goes to the processor, which classifies it as an expense (R-2), a correction of a recent expense (R-7 AC7), a policy (R-13), a new category (R-18), a capability call (R-24) or conversation (R-16).
- AC6: A decision `awaiting_text` for 15 minutes without receiving text returns to `open`; its buttons still work. The `amend_expense` question a row of the desktop app's "Gastos" asks of its own (desktop PRD DK-17 AC6) is shown in no message and has no buttons left, so it is closed instead, `expired` with its proposal `rejected` as R-7 AC8 closes one, and the row's next press asks a new one (backlog B63).
- AC7: The commands `/login` and `/logout`, their buttons, and the text a running login waits for (R-27) are handled by code before AC1 to AC5 and never reach the processor.
- AC7b: Right after AC7, `/mcp <tarea>` is a task with connections (`docs/desktop-prd.md` DK-11 AC2) and `/mcp` alone answers how to ask one; neither is classified by AC5. While setup is incomplete it gets the setup guide (R-28), as every other message.
- AC8: After AC7 and before AC1 to AC5, `/start` and, while setup is incomplete, every message are handled by code (R-28) and never reach the processor.

### R-18 Categories
- AC1: A message such as "crea la categoría gasolina" proposes a category; it is created only after the principal answers "Sí" to S-15, which replies S-37, and "No" replies S-34. A category that already exists is not proposed again: the reply is S-36. The processor can never create one by itself (R-5 AC3).
- AC2: Category names are stored in lowercase and must be unique.
- AC3: If the principal states a category that does not exist ("40 € gasolina, categoría gasolina"), the expense is registered without a category and S-15 is sent. On "Sí", the category is created and assigned to that expense with `category_basis = 'declared'`.

### R-19 Retention job
A deterministic job, the internal **retain** operation, runs at `ANOMANDER_RETENTION_CRON` (default `0 3 * * *`) in `TZ` and once at startup. It only changes `status` columns, deletes temporary images and sends the notices below, except the erase of AC6.
- AC1: Inferences with `status = 'current'` that do not belong to a registered expense and are older than 30 days become `expired`.
- AC2: Pending decisions still `open` 7 days after `created_at` become `expired`, their proposal becomes `rejected`, and their pending expense becomes `refuted`, so no current expense remains.
- AC3: Queued receipts past `keep_until` are handled as in R-8 AC5.
- AC4: Running the job twice in a row changes nothing the second time.
- AC5: A receipt that an earlier run of the daemon left `'queued'` without `keep_until` (it stopped while reading it) is abandoned: the principal receives S-5, then its images are deleted and `documents.status` becomes `'unreadable'` with `image_deleted_at` set. A receipt received by the running daemon is never abandoned, since it may still be being read. When S-5 or S-14 cannot be sent, the receipt stays as it is and the failure is logged once, not on every run.
- AC6: Actions of the history of what ANOMANDER did (`docs/desktop-prd.md` DK-14) that ended more than 30 days ago are erased, outside the ledger, as a confirmed erase is (security audit L3, 2026-11-20). This is the one row deletion the job makes.

### R-20 Supported inputs
| Input | Behaviour |
| --- | --- |
| Text | Routed by R-17 |
| Photo | A receipt (R-3) |
| Image sent as a file (`image/*` MIME type) | Same as a photo |
| Album (`media_group_id`) | One receipt with several images (R-3 AC4) |
| Caption on a photo | A declaration of the principal (R-3 AC5) |
| PDF | Not read in v1; reply S-18 |
| Voice, video, sticker, location, contact or any other type | Reply S-17 |
| Edited message | Ignored and logged at `info` level |
| File larger than 20 MB (Telegram's bot download limit) | Reply S-20 |

- AC1: Each row of the table has an integration test against the fake Telegram API.

### R-21 Phrased replies
The assistant may word its confirmations in its own voice; the facts in them always come from code.
- AC1: The replies S-1, S-2, S-16, S-21, S-36, S-39, S-40 and S-41 may be phrased by the processor. Code passes it the §12 string as the reference and the facts read from the database (S-1 and S-2: total, merchant and category of the stored row; S-21: the date; S-36: the category name; S-39: the merchant and the category; S-40: the text and `{cuando}`; S-41: the text). S-36, S-39, S-40 and S-41 are phrased in the same processor call that read the message.
- AC2: Code sends the phrased text only if it contains every fact, formatted as in §12, contains no amount that is not among the facts or in the reference string, and is at most 280 characters. Otherwise, or when the processor fails or the daily AI budget is exhausted (R-12), it sends the §12 string unchanged.
- AC3: Every other string in §12 is sent verbatim and never goes through the processor.
- AC4: The phrasing call passes no tools (R-14 AC3) and counts against the daily AI budget (R-12).

### R-22 Failure reply
The principal always gets an answer.
- AC1: If handling a principal message fails before anything is stored (the processor errors or does not answer within its timeout, or an internal error), the reply is S-22, verbatim, and the error is logged. A processor answer code cannot use (not the expected JSON, or a category or policy naming words the principal did not write, R-5 AC3) is handled the same way; S-16 is only for an amount that is not written (R-2 AC6).
- AC2: Every processor call has a timeout, so a model that does not answer never blocks later messages.
- AC3: A processor call that fails with a transient provider error (overloaded or rate limited, as pi-ai classifies it) is retried twice, after 1 and then 2 seconds, before it counts as failed. Each retry is one more call against the daily AI budget (R-12), and none is made once the budget is spent.

### R-23 Conversation memory
ANOMANDER remembers lasting facts about the principal, such as "soy vegetariano", and uses them to converse (G7) and, since 2026-11-20, in a look at the screen and a task on the computer, never in a task with connections (desktop PRD DK-14 AC1: "También me gustaría que recordara quién soy"). They never become an expense fact (AC4).
- AC1: In the same processor call that interprets a principal text (R-2, R-16), the processor may return lasting facts about the principal, each with its text, the words of the message it rests on, and whether the principal said it. No extra processor call is made.
- AC2: Code stores each fact as an assertion about the principal with predicate `memory`: mode `declared` and actor `principal` only when the processor says the principal said it and its quote appears in the message; otherwise mode `inferred` and actor `processor`. The source is the Telegram message. The fact's text and quote are stored in `memory_texts`, not in the assertion.
- AC3: A fact that replaces a current memory ("ya no soy vegetariano") stores the new memory with `supersedes_id`, sets the old one to `refuted` and erases its text, and the turns of the stored conversation where the principal said it (its quote in a principal's own message, or its text in any message, matched as whole words ignoring case and accents; each with its turn), as AC6 and AC7 do, so no outdated text is kept. The turn that replaces it, stored after the new memory is saved, is matched the same way and is not stored when it holds those words (B55); only that turn is: a turn of the other door stored meanwhile is not matched, and a turn that failed after the memory was saved leaves nothing to match a later one (B81).
- AC4: Conversation replies receive the current memories: all of them up to 50, and beyond that the 50 the message matches best in the FTS5 index. Memories may shape the conversational reply and, since 2026-11-20, a look at the screen and a task on the computer (desktop PRD DK-14 AC1), never a task with connections nor an expense: code rejects any expense inference other than the inferred category whose quote is not in the message (R-14 AC2), so neither a memory nor a recent turn ever becomes an expense fact; the inferred category is picked among the existing categories and yields to a declared one and to policies (R-5).
- AC5: When the principal asks what ANOMANDER remembers, code replies S-27 with every current memory, or S-28 when there is none. The desktop app also lists them, each marked "Me lo dijiste" or "Lo deduje", in its "Memoria" screen (desktop PRD DK-18).
- AC6: When the principal asks to forget something, the processor only picks the matching current memories; code asks S-29 with `Sí` and `No`, or replies S-32 when none matches. `Sí` erases each memory's text and quote from `memory_texts` and the FTS5 index, sets its assertion to `expired`, erases the stored conversation (R-16 AC3), so S-29 and the message that asked go with it, and replies S-30 (when an erase fails, the question stays open and the reply is S-22); `No` erases nothing and replies S-31, or S-200 when a `Sí` to that same question failed after it had forgotten one of those memories (B55); a memory forgotten from the desktop app's "Memoria" between the question and `No`, with no `Sí` pressed or after a `Sí` that failed before it forgot any, gets S-31 (B81, B83). Each `Sí` is recorded before it erases, as an action of the proposal that `failed` until the answer is recorded, when it becomes `executed`, and the `Sí` that forgets one of those memories marks its proposal's payload `erased` in that same transaction, so a `No` knows whether one ran and erased (B83; a `Sí` that failed halfway under a build before this mark gets S-31). "Olvidar" on one memory in the desktop app's "Memoria", once confirmed there, erases it the same way but, of the stored conversation, only the turns that say it, matched as AC3 matches a replaced memory, except that a text or quote of fewer than 3 words takes only a principal's message that is exactly it (desktop PRD DK-18 AC4, decided by the principal on 2026-11-24: "Solo los mensajes que lo contienen"; a reply that said it in other words stays). The assertion stays, with no text, as the mark that something was remembered and forgotten.
- AC7: Erasing is real: the connection runs with `PRAGMA secure_delete = ON`, the FTS5 index with `secure-delete`, and the WAL is checkpointed after each erase, so the text does not survive in free pages; the stored conversation (R-16 AC3) is erased the same way. Every backup copy beside the database (§16), daily or taken before a migration, gets the same erase when a memory is forgotten (AC6, "Olvidar" in DK-18 AC4) and when the stored conversation is erased: each copy is opened with `secure_delete` on, erased with the same statements on the tables it has (a copy taken before a migration may lack `memory_texts` or `conversation`), vacuumed when it changed, and kept with mode `600`; a memory is erased in a copy only when the copy holds it as the same assertion (subject, source, valid and creation times), so a copy of another database never loses another memory; leftover `.partial` copies (B54) are deleted. A copy with nothing to erase is only read, never written nor its mode changed. The conversation erase reaches the copies from "Borrar conversación", a confirmed forget and a confirmed erase of the history (desktop PRD DK-14 AC4). A copy that cannot be opened or erased is left as it was, never deleted or truncated, the other copies are still erased, and the erase fails only once everything it erases in the database is erased (S-22; a confirmed forget keeps its question open, and a `Sí` pressed again reaches that copy). The error names no path. A copy that can never be erased keeps every erase failing. "Olvidar" on a memory cannot be retried: once the database is erased the memory is no longer current, so "Memoria" no longer lists it, and its text stays in that copy until newer copies replace it (§16) or the principal deletes it. To delete one, the principal stops the daemon and deletes it, a file named `<db>.backup-*` beside the database (`anomander.db.backup-*` in the data folder by default). A copy left with a hot journal by a daemon stopped mid-erase is rolled back by the next erase and erased then; a leftover `.partial` that cannot be deleted, and a folder that cannot be listed, fail the erase too, without a path. Not erased from older copies: a replaced memory's text (AC3), an erased action (desktop PRD DK-14, DK-18) and what retention erases (R-19); they leave as newer copies replace them. Exports (R-29 AC3) are files the principal asked for and are never touched.
- AC8: Memory text never appears in logs and is never written to Engram (§19).

### R-24 Capability layer
ANOMANDER is a personal assistant; expenses were its first matter, not its limit. What it can do for the principal grows by adding capabilities, each one self-contained.
- AC1: A capability declares the kinds of request it handles, the instructions and JSON shape it adds to the text interpreter's prompt, the schema code validates the processor's answer with, and the handler that carries it out. The text interpreter builds its prompt from the registered capabilities; adding a capability changes no routing code.
- AC2: The processor never carries out a capability. In the single call that reads the message (R-14), it returns at most one capability call; code validates it against that capability's schema, and an answer that does not validate is handled as R-22 AC1.
- AC3: Writes stay with code. The capability's handler decides, by the authority model (§8), whether a write runs at once, needs the principal's answer to a decision with buttons, or is refused. Reading the principal's own data needs no confirmation.
- AC4: Reminders and tasks (R-25) are the first capability. Expenses, memories, categories and policies keep their current kinds; moving them into capabilities is not part of M5.
- AC5: The prompts present ANOMANDER as a personal assistant, not as an expenses assistant.

### R-25 Reminders and tasks
The principal asks ANOMANDER to remember things for them: at a time, on a schedule, or with no date at all.
- AC1: The text interpreter receives the current date and time in `TZ` and the pending reminders and tasks, each with its ID, text and when.
- AC2: A message such as "recuérdame mañana llamar a mamá" creates a reminder at once, without buttons, and replies S-40. The processor returns the text, quoted from the message, and the local time in `TZ`; it works out relative times ("mañana", "en dos horas", "el viernes"). A day without a time means 9:00, which S-40 states. Code stores the reminder only if its text appears in the message, with a `reminder` assertion about it: mode `declared`, actor `principal`, source the Telegram message.
- AC3: A reminder may repeat every day, every week on one or more days, or every month on one day, always at one time. Any other repetition ("cada dos semanas", "el último viernes de cada mes") is not stored and the reply is S-51. A monthly reminder on a day that a month does not have (29, 30 or 31) is sent on that month's last day (assumption).
- AC4: A time that has already passed is not stored and the reply is S-52.
- AC5: A message such as "tengo que comprar pilas" with no date creates a task the same way and replies S-41. A task is listed but never sent. Giving a pending task a time ("lo de las pilas, recuérdamelo el sábado") turns it into a reminder and replies S-40.
- AC6: S-40 and S-41 are phrased in the same processor call that read the message (R-21); their facts are the text and, for S-40, `{cuando}`.
- AC7: Every minute and at startup, code sends each pending reminder whose time has come, unasked (R-16 AC3): S-42, or S-43 when it is sent more than 10 minutes after its time, for example after the daemon was down. A one-time reminder is then `sent`. A repeating reminder sends only its latest missed occurrence and moves to its next occurrence after now.
- AC8: When the principal asks what is pending ("¿qué tengo pendiente?"), code replies S-44 with every pending reminder, soonest first, followed by every pending task, oldest first; or S-45 when there is none.
- AC9: When the principal asks to cancel something, the processor only picks the matching pending reminders and tasks; code asks S-46 with `Sí` and `No`, or replies S-49 when none matches. `Sí` sets each one to `cancelled`, sets its `reminder` assertion to `expired`, and replies S-47; `No` changes nothing and replies S-48.
- AC10: When the principal says they did something ("ya compré las pilas"), the processor picks the matching pending reminders and tasks; code sets each one to `done`, without buttons, and replies S-50, or S-49 when none matches. A done reminder or task is kept, not deleted.
- AC11: `{cuando}` is written by code in `TZ`: `hoy a las 9:00`, `mañana a las 9:00`, `ayer a las 9:00` or `el 29 de octubre a las 9:00` for one time; `todos los días a las 9:00`, `todos los lunes y jueves a las 8:00` or `el día 15 de cada mes a las 9:00` for a repetition. At 1:00 it reads `a la 1:00`.
- AC12: Reminder text never appears in logs and is never written to Engram (§19).

### R-26 Morning digest
A short message each morning with what the principal has today. It is off by default and exists only when the principal asks for it; ANOMANDER never offers it.
- AC1: A message such as "mándame un resumen cada mañana a las 7:30" asks S-53 with `Sí` and `No`; without a time it asks for 8:00. The processor only returns the time; code asks. It is the second capability (R-24).
- AC2: `Sí` grants a permission with operation `send_morning_digest` and `conditions_json` `{"time": "HH:mm"}`, revoking any earlier one, and replies S-54; `No` grants nothing and replies S-55. ANOMANDER never grants this permission itself (§8.1).
- AC3: Asking for another time ("pásame el resumen a las 9") asks S-53 again with the new time, because it changes what was authorized. Asking for the time already active replies S-59 and asks nothing. A new S-53 closes any earlier one still unanswered, so only the latest time can be granted.
- AC4: A message such as "deja de mandarme el resumen" revokes the permission at once, without buttons, and replies S-56, or S-58 when none is active.
- AC5: While the permission is active, code sends S-57 at its time in `TZ`, once a day, unasked (R-16 AC3), built by code with no processor call and no AI budget: the pending reminders due today from now on, soonest first; every pending task, oldest first; and the number of expenses whose status is `pending`. A part with nothing is left out, and on a day when every part is empty nothing is sent.
- AC6: If the daemon was down at the digest's time, it is sent at startup when that is still before 12:00 in `TZ`; later than that, the day is skipped (assumption). A digest is never sent twice on the same day.
- AC7: Digest and reminder text never appear in logs (R-25 AC12).
### R-27 Model login from Telegram
The principal can connect ANOMANDER to a model through their subscription (ChatGPT, Kimi Code) instead of an API key, from Telegram or from a terminal (R-15 AC3).
- AC1: `/login` replies S-60 with one button per account that supports login: `ChatGPT` (pi-ai provider `openai`) and `Kimi Code` (`kimi-coding`). Claude and GitHub Copilot are not offered, because their providers may suspend accounts whose subscription is used outside their own apps; they and the providers without a subscription login (for example opencode, Gemini or DeepSeek) are reached with an API key in `.env`, never pasted in the chat. It is a command handled by code, so it works when no model is reachable yet.
- AC2: Pressing an account starts that provider's login in pi-ai and sends its link as a URL button `Abrir`: S-62 for ChatGPT, whose redirect fails on a phone; S-63 with the device code for Kimi Code, which needs nothing pasted back.
- AC3: While a login waits for a pasted code or address, the next principal text goes to it, before any other route (R-17 AC7), from Telegram or from the desktop app's chat (desktop PRD DK-4 AC7). The bot deletes that message from the chat once read. The pasted text is never stored, logged or added to the recent turns (R-16 AC3).
- AC4: On success the reply is S-64; on failure, or after 10 minutes without an answer, the login is abandoned and the reply is S-65. Only one login runs at a time; `/login` during one abandons it first.
- AC5: The credentials are stored in the file at `ANOMANDER_AUTH_PATH` (default `./data/auth.json`), created with permissions `600`, written atomically, and read on every request, so a login made from a terminal is used without a restart. pi-ai refreshes expired tokens. Tokens are never sent to the chat, logged or written anywhere else. A stable installation ID that ChatGPT's login requires is kept beside it, in `<ANOMANDER_AUTH_PATH>.device-id`, also `600`. Writes from two processes are not locked against each other: the rename keeps the file whole, and a login lost to a simultaneous token refresh has to be repeated.
- AC6: `/logout` replies S-66 with one button per connected account, including a Claude or GitHub Copilot login stored before AC1 dropped them, or S-68 when there is none; pressing one deletes its credentials and replies S-67.
- AC7: `pnpm run login [provider]` and `pnpm run logout <provider>` do the same from a terminal on the server, with the same file (`pnpm login` alone is pnpm's own registry command).
- AC8: Each provider sets its own terms for using a subscription outside its apps; the README asks the principal to check them before connecting.

### R-28 Setup guide
When something the daemon needs from `.env` is missing, it says what instead of failing silently.
- AC1: `/start` replies S-69 when setup is complete, or the guide otherwise. It is handled by code (R-17 AC8) and is never a recent turn.
- AC2: Setup is incomplete when `ANOMANDER_MODEL` or `ANOMANDER_VISION_MODEL` is unset (S-71), names a model pi-ai does not know (S-72, once per variable), or a provider of those models has neither a login nor an API key (S-73, once per provider, named by its `/login` button label, or by its pi-ai provider ID when it has none).
- AC3: The guide is S-70 followed by one line per gap, in the order of AC2. While setup is incomplete, the daemon sends it once when it starts and replies it to every text, receipt and button press except the routes of R-17 AC7. The same gaps are logged in English at start. In the desktop app's chat the lines are S-171 to S-173, which name the app's window instead of `.env` and `/login` (desktop PRD DK-23 AC5).
- AC4: The connection gaps are checked on every message, so a login (R-27) completes setup without a restart. The check runs before the message's turn and gives up after 5 seconds, counting setup as complete; a complete setup is not checked again for 30 seconds (T14). A model gap needs a change to `.env` and a restart. Until then no processor call runs. While a model is unset, no store access or scheduled job runs either. A model that is named but pi-ai does not know (S-72), such as one pi-ai dropped after it was saved, keeps the store, its migrations, the read API and every scheduled job that needs no model (reminders, digest, weekly summary, retention, daily backups); a receipt queued by the budget (R-12 AC3) waits, with its images, until a model is set, and the desktop app's window says the model is no longer available instead of that ANOMANDER is running (desktop PRD DK-23).
- AC5: The daemon needs at least one front door: Telegram (`TELEGRAM_BOT_TOKEN` with `ANOMANDER_PRINCIPAL_CHAT_ID`) or the desktop app's local channel (`ANOMANDER_LOCAL_TOKEN`, `docs/desktop-prd.md` DK-3). Without either, nobody can talk to it, so it exits and its log names both, with where to get the Telegram ones (@BotFather, @userinfobot). Half of Telegram, one variable without the other, is an error that names the missing one. Without Telegram nothing polls or is sent there, and what only Telegram serves (`/login`, `/logout`, `/mcp`, `/exportar`) is absent; messages sent unasked reach the desktop app while it is connected, and wait for it otherwise (desktop PRD DK-22).

### R-29 Backup and export
The principal's data survives a damaged file and can leave in files they can open (B5).
- AC1: Every day, right after the retention job (R-19), the daemon copies the database with `VACUUM INTO` beside its file, at most once per UTC day, and keeps the 7 newest daily copies, apart from the 3 taken before migrations (§16).
- AC2: A daily copy that cannot be written is logged without its path and made at the next run; the daemon keeps running.
- AC3: `/exportar` in Telegram writes the views `gastos`, `lineas_de_compra` and `pendientes_de_confirmar` (`docs/read-access-prd.md` RA-1) as one CSV file each and all three in `ledger.json`, in a new dated folder under `exports/` in the data folder, and replies S-79 followed by the four files as documents. It is handled by code, never reaches the processor and is never a recent turn. When the files cannot be written it replies S-80, as it does with an in-memory store (`ANOMANDER_DB_PATH=:memory:`), which has no data folder and writes nothing. While setup is incomplete it gets the setup guide (R-28), as every other message.
- AC4: In the desktop app, `/exportar` replies S-81 and writes nothing: for now the export only reaches the principal through Telegram.

### R-30 Expense query
The principal asks what they spent ("¿cuánto llevo gastado este mes?") and gets figures computed by code, as the weekly summary's are (R-10). It is the fourth capability (R-24), and it only reads: no confirmation is needed (R-24 AC3).
- AC1: The processor only returns the call `{"kind":"expense_query","from":"YYYY-MM-DD","to":"YYYY-MM-DD","category":…,"merchant":…}`: the period it resolves from the message and today in `TZ` ("este mes", "este año", "la semana pasada", "en octubre", "ayer"), both days included, and optionally an existing category ("en el súper" names `supermercado` when it exists) and a merchant as the principal wrote it. "En total" or "desde siempre" is `"from": null`: the period starts at the first current or pending expense. A period that ends after today ends today (assumption). A month named without a year ("en diciembre") is the latest one that is not after today, so asked in January it is last December (assumption); when the processor answers a whole month after today and the message does not write its year, code moves it to that month.
- AC2: Every figure is computed in code from the `expenses` rows with status `current` whose `occurred_on` falls in the period and that match the filters: the total, the number of expenses and `{desglose}`. No figure ever comes from the processor; anything else in its call is ignored. The reply is S-90, or S-91 with a filter, sent verbatim (R-21 AC3).
- AC3: Without a category, `{desglose}` lists the categories with expenses in the period as S-9 writes them (`{Categoria} {importe}`, joined by ` · `, highest first, `Sin clasificar` last). With a category, it lists the 3 merchants with the most spent in it (assumption), as `{Comercio} {importe}`, followed by `Otros {importe}` with the rest (other merchants and expenses without one) when there is any, so `{desglose}` always sums `{total}`. A merchant matches every merchant whose name contains it, ignoring case and accents. `{filtro}` is the category, the merchant as written, or `{comercio} ({categoria})` with both.
- AC4: The expenses of the period that match the filters and are pending confirmation are never in the total; when there is any, S-94 follows the answer.
- AC5: A period with no current expense that matches gets S-92, or S-93 with a filter, followed by S-94 when some are pending.
- AC6: Interpreting the message is the one processor call of R-14 and counts against the daily AI budget (R-12); computing the answer makes none.
- AC7: A call code cannot answer is handled as R-22 AC1 (S-22, and the reason logged without the message): a date that does not exist, a period that ends before it starts or starts after today, a category that does not exist, or a merchant that is not in the message (ignoring case and accents).
- AC8: The answer reaches the door the question came from, Telegram or the desktop app (DK-4), and is stored as a turn of the conversation (R-16 AC3) like every reply.

## 12. User-facing strings (verbatim, `es-ES`)

The table below is the Spanish reference. The English table in `packages/protocol/src/strings.ts` says the same with the same keys and placeholders; it is used when `ANOMANDER_LOCALE` is `en`, where amounts read `€23.40` (`US$12.30`), dates `29 October`, and a reminder's `{cuando}` reads `today at 9:00`, `on 29 October at 9:00` or `every Monday and Thursday at 8:00`.

S-1, S-2, S-16, S-21, S-36, S-39, S-40 and S-41 are the reference and the fallback for the phrased replies of R-21; every other string is sent exactly as written.

Amounts are formatted with `Intl.NumberFormat('es-ES', { style: 'currency', currency })` in the expense's own currency (`expenses.currency`), for example `23,40 €` or `12,30 US$`; an amount that is no expense's, such as S-103's example, is in the principal's currency, `ANOMANDER_CURRENCY` (DK-25). One currency per principal and no conversion: a total or a `{desglose}` amount whose expenses hold more than one currency is said per currency, the principal's first and then by code, joined as a list (`45,20 € y 12,00 US$`), never added up. Dates use `d 'de' MMMM`, for example `29 de octubre`.

| ID | String |
| --- | --- |
| S-1 | `Apuntado: {total} en {comercio} ({categoria}).` |
| S-2 | `Apuntado: {total} ({categoria}).` |
| S-3 | `No cuadra: las líneas suman {suma} y el total dice {total}. ¿Qué hago?` |
| S-4 | `Parece repetido: ya apunté {total} en {comercio} el {fecha}. ¿Lo apunto otra vez?` |
| S-5 | `No he podido leer el ticket. ¿Me escribes el total y el comercio?` |
| S-6 | `{total} en {comercio}, el {fecha}. Lo clasificaría como {categoria}. ¿Lo apunto?` |
| S-7 | `¿Qué cambio? Escríbelo, por ejemplo: total 28,40` |
| S-8 | `Corregido: {total} en {comercio} ({categoria}).` |
| S-9 | `Semana del {inicio} al {fin}: {total}. {desglose}. Pendientes de confirmar: {pendientes}.` |
| S-10 | `He llegado al límite diario de IA. Leeré este ticket mañana.` |
| S-11 | `¿Guardo la regla «{comercio} es {categoria}»?` |
| S-12 | `He notado que {patron}. ¿Lo convierto en regla?` |
| S-13 | `Todavía no he podido leer el ticket que me enviaste el {fecha}. ¿Lo guardo hasta poder leerlo? Si no, lo borro en una hora.` |
| S-14 | `He borrado sin leer el ticket que me enviaste el {fecha}.` |
| S-15 | `¿Creo la categoría «{categoria}»?` |
| S-16 | `No tengo claro el importe. ¿Me lo escribes? Por ejemplo: 23,40` |
| S-17 | `De momento solo entiendo texto y fotos de tickets.` |
| S-18 | `Todavía no leo PDF. ¿Me mandas una foto del ticket?` |
| S-19 | `Esa pregunta ya no está abierta.` |
| S-20 | `La imagen es demasiado grande. ¿Me mandas una foto más ligera?` |
| S-21 | `La fecha {fecha} es posterior a hoy. ¿Me dices cuándo fue el gasto?` |
| S-22 | `Algo ha fallado y no he podido procesar tu mensaje. ¿Me lo vuelves a enviar en un rato?` |
| S-23 | `Descartado: no he apuntado {total} en {comercio}.` |
| S-24 | `Vale, lo guardo hasta poder leerlo, como mucho hasta el {fecha}.` |
| S-25 | `Vale, si no consigo leerlo antes, lo borro en una hora.` |
| S-26 | `He llegado al límite diario de IA y hoy no puedo procesar más mensajes. ¿Me lo vuelves a enviar mañana?` |
| S-27 | `Esto es lo que recuerdo de ti:` followed by one line per memory, `· {texto} (me lo dijiste)` when declared or `· {texto} (lo deduje)` when inferred |
| S-28 | `Todavía no recuerdo nada de ti.` |
| S-29 | `¿Olvido esto?` followed by one line per memory, `· {texto}` |
| S-30 | `Hecho, lo he olvidado.` |
| S-31 | `Vale, no olvido nada.` |
| S-32 | `No encuentro nada así en lo que recuerdo.` |
| S-33 | `{total} en {comercio}, con fecha {fecha}, que aún no ha llegado. ¿Lo apunto así o corrijo la fecha?` |
| S-34 | `Vale, no la creo.` |
| S-35 | `Vale, no guardo la regla.` |
| S-36 | `La categoría «{categoria}» ya existe.` |
| S-37 | `Hecho, he creado la categoría «{categoria}».` |
| S-38 | `Hecho, he guardado la regla «{comercio} es {categoria}».` |
| S-39 | `Ya tengo la regla «{comercio} es {categoria}».` |
| S-40 | `Te lo recuerdo {cuando}: {texto}.` |
| S-41 | `Apuntado en tus pendientes: {texto}.` |
| S-42 | `Recordatorio: {texto}.` |
| S-43 | `Recordatorio (era para {cuando}): {texto}.` |
| S-44 | `Esto tienes pendiente:` followed by one line per reminder, `· {texto} ({cuando})`, and one per task, `· {texto}` |
| S-45 | `No tienes nada pendiente.` |
| S-46 | `¿Cancelo esto?` followed by one line per reminder, `· {texto} ({cuando})`, and one per task, `· {texto}` |
| S-47 | `Hecho, cancelado.` |
| S-48 | `Vale, no cancelo nada.` |
| S-49 | `No encuentro nada así en tus pendientes.` |
| S-50 | `Hecho: {texto}.` |
| S-51 | `Todavía no sé repetir recordatorios así. Puedo cada día, cada semana o cada mes.` |
| S-52 | `Esa hora ya pasó. ¿Para cuándo lo quieres?` |
| S-53 | `¿Te mando cada mañana a las {hora} un resumen con tus recordatorios del día, tus pendientes y los gastos por confirmar?` |
| S-54 | `Hecho: te lo mando cada mañana a las {hora}.` |
| S-55 | `Vale, no te lo mando.` (also the "No" to S-74) |
| S-56 | `Hecho, ya no te mando el resumen de la mañana.` |
| S-57 | `Buenos días.` followed by the parts that have something: `Hoy:` with one line per reminder, `· {hora} {texto}`; `Pendientes:` with one line per task, `· {texto}`; and `Gastos por confirmar: {n}` |
| S-58 | `No tenía activado el resumen de la mañana.` |
| S-59 | `Ya te lo mando cada mañana a las {hora}.` |
| S-60 | `¿Con qué cuenta me conecto?` |
| S-61 | Retired: it was Claude's copy-code login, no longer offered (R-27 AC1). |
| S-62 | `Abre el enlace y acepta. Cuando el navegador dé error, copia la dirección completa de esa página y pégamela aquí.` |
| S-63 | `Abre el enlace y escribe este código: {codigo}` |
| S-64 | `Conectado con tu cuenta de {cuenta}.` |
| S-65 | `No he podido conectar con tu cuenta de {cuenta}. Puedes intentarlo otra vez con /login.` |
| S-66 | `¿Qué cuenta desconecto?` |
| S-67 | `Hecho, he desconectado tu cuenta de {cuenta}.` |
| S-68 | `No hay ninguna cuenta conectada.` |
| S-69 | `¡Hola!` |
| S-70 | `¡Hola! Me falta:` followed by one line per gap (S-71 to S-73) |
| S-71 | `- El modelo y el modelo de visión (ANOMANDER_MODEL y ANOMANDER_VISION_MODEL en el .env).` |
| S-72 | `- Otro modelo en {variable}: {modelo} ya no está disponible o no existe.` |
| S-73 | `- Conectar tu cuenta de {proveedor} (/login o su API key en el .env).` |
| S-74 | `¿Te mando cada semana un resumen de tus gastos?` |
| S-75 | `Hecho: te mando el resumen de tus gastos cada semana.` |
| S-76 | `Ya te mando el resumen de tus gastos cada semana.` |
| S-77 | `Hecho, ya no te mando el resumen semanal.` |
| S-78 | `No tenía activado el resumen semanal.` |
| S-79 | `Aquí tienes tus datos: gastos, líneas de compra y pendientes de confirmar, en CSV y en JSON.` |
| S-80 | `No he podido exportar tus datos. Inténtalo de nuevo en un rato.` |
| S-81 | `De momento la exportación solo llega por Telegram: escribe /exportar allí.` |
| S-90 | `{periodo}: {total} en {gastos}. {desglose}.` |
| S-91 | `{periodo}, en {filtro}: {total} en {gastos}. {desglose}.` |
| S-92 | `{periodo} no hay gastos.` |
| S-93 | `{periodo} no hay gastos en {filtro}.` |
| S-94 | `Pendientes de confirmar: {pendientes}.` (after S-90 to S-93, separated by a space) |
| S-100 | `Deshecho: he quitado {total} en {comercio} de tus gastos.` |
| S-101 | `Deshecho: he quitado {total} de tus gastos.` |
| S-102 | `Corregido: {total} ({categoria}).` (S-8 for an expense with no merchant, R-7 AC2) |
| S-103 | `¿Qué gasto corrijo? Dímelo con su importe, por ejemplo: el de 23,40 €.` |
| S-104 | `No encuentro un gasto reciente que corregir.` |
| S-105 | `Deshecho: vuelve a ser {total} en {comercio} ({categoria}).` ("Deshacer" under a correction, R-7 AC9) |
| S-106 | `Deshecho: vuelve a ser {total} ({categoria}).` (S-105 for an expense with no merchant) |
| S-130 | `Lo he dejado aquí. Lo que ya estaba hecho se queda como está.` (a turn stopped from the app, desktop PRD DK-19 AC4) |
| S-171 | `- Elegir el modelo: abre Configuración, en la barra de arriba.` (S-71 in the desktop app's chat, desktop PRD DK-23 AC5) |
| S-172 | `- Otro modelo: {modelo} ya no está disponible o no existe. Elige otro en Configuración.` (S-72 in the app's chat, once per model) |
| S-173 | `- Conectar tu cuenta de {proveedor}: pon su clave en Configuración o conéctala en Suscripciones.` (S-73 in the app's chat) |
| S-180 | `Permitir siempre` (desktop PRD DK-24 AC1: a button under a call of a task with connections) |
| S-181 | `Quiero usar «{herramienta}» de «{servidor}» con: {resumen}` followed, on the next line, by the exact JSON of the arguments (DK-24 AC4) |
| S-182 | `Quiero usar «{herramienta}» de «{servidor}», sin datos.` followed by `{}`, for a call with no arguments (DK-24 AC4) |
| S-183 | `Siempre permitidas:` (DK-24 AC3, in "Conexiones") |
| S-184 | `Quitar` (DK-24 AC3) |
| S-185 | `No se han podido leer las herramientas siempre permitidas.` (DK-24 AC3) |
| S-186 | `No se ha quitado. Inténtalo otra vez.` (DK-24 AC3) |
| S-187 | `Se ha perdido la conexión con ANOMANDER y no sé si se ha quitado. Vuelve a abrir Conexiones para verlo.` (DK-24 AC3) |
| S-188 | `«Permitir siempre» deja usar «{herramienta}» de «{servidor}» sin preguntarte mientras la tarea no haya leído nada de una herramienta; después te pregunto otra vez.` (DK-24 AC2, below the JSON of a call that offers "Permitir siempre") |
| S-189 | `Tienes «Permitir siempre» para esta herramienta, pero te pregunto porque esta tarea ya ha leído lo que respondió una herramienta, y eso pudo pedir esta llamada.` (DK-24 AC2, below the JSON of a granted call that asks again) |
| S-190 | `Se aplican cuando ANOMANDER vuelve a arrancar, que es al guardar.` (desktop PRD DK-25 AC5: under "Zona horaria y moneda" in Configuración) |
| S-191 | `Las fechas de tus gastos y la hora de tus recordatorios.` (DK-25 AC5, under "Zona horaria") |
| S-192 | `La de los gastos nuevos. Los que ya están guardados siguen en la suya: no se convierten.` (DK-25 AC5, under "Moneda") |
| S-193 | `Su código ISO 4217, de tres letras, como SEK. Ha de tener céntimos.` (DK-25 AC5, under "Código de la moneda") |
| S-194 | `Escribe el código de una moneda que exista y tenga céntimos (dos decimales), como SEK.` (DK-25 AC6: a code that is not a currency, or one without two decimals) |
| S-195 | `Se usan sin preguntarte hasta que la tarea lee lo que respondió una herramienta; desde ahí, te preguntan.` (DK-24 AC3, in "Conexiones" under the tools allowed always) |
| S-200 | `Vale, no olvido nada más, pero parte ya estaba olvidado y no puedo recuperarlo.` (R-23 AC6: `No` after a `Sí` that failed once it had forgotten part of it) |
| S-201 | `Vale, no borro nada más, pero parte ya estaba borrado y no puedo recuperarlo.` (desktop PRD DK-14 AC4: `No` after a `Sí` that failed once it had erased the actions) |

When there is no category, `{categoria}` is `sin clasificar`. In S-9, each category name in `{desglose}` starts with a capital letter (R-10 AC4), for example `Supermercado 45,20 € · Restaurantes 23,00 € · Sin clasificar 0,00 €`. Telegram commands are in English (`/start`, `/login`, `/logout`), except `/exportar` (R-29 AC3); what the principal reads stays in Spanish. Button labels: `Apuntar`, `Corregir`, `Descartar`, `Deshacer` (with `Corregir`, under S-1 and S-2 of a text expense, R-7 AC4; alone under S-8 and S-102 of a correction, R-7 AC9), and for S-11, S-12, S-13, S-15, S-29, S-46, S-53 and S-74 `Sí` and `No`; S-60 and S-66 have one button per account (`ChatGPT`, `Kimi Code`), and S-62 and S-63 an `Abrir` button with the link. In S-53, S-54, S-57 and S-59, `{hora}` is written `7:30` or `8:00`; at 1:00 the sentence reads `a la 1:00`. In S-50, `{texto}` lists the texts joined with `, ` and ` y ` before the last one. In S-90 to S-93 (R-30), `{periodo}` is `Del {inicio} al {fin}`, or `El {dia}` when the period is one day; when the period is not within the current year, each date names its year (`Del 1 de noviembre de 2025 al 24 de noviembre de 2026`); `{gastos}` is `1 gasto` or `{n} gastos`; when `{desglose}` is empty, ` {desglose}.` is left out. DK-25's section of Configuración is `Zona horaria y moneda`, with the fields `Zona horaria` (its first option `La del reloj del ordenador`), `Moneda` (its last option `Otra`) and `Código de la moneda`; S-195 went to DK-24 AC3 (what "Permitir siempre" covers, in "Conexiones"), and S-196 to S-199, reserved for DK-25, are unused.

## 13. Data model

SQLite, one file, opened with `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON` and `PRAGMA recursive_triggers = ON` (without it, `REPLACE` would bypass the ledger triggers). An append-only assertion ledger plus "currently believed" tables that always carry their mode. Money is stored in integer cents.

```sql
-- World
CREATE TABLE entities (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('principal', 'merchant')),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE categories (           -- created only by the principal
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE CHECK (name = lower(name)),  -- 'supermercado', 'restaurantes'
  created_at TEXT NOT NULL
);

CREATE TABLE documents (            -- the receipt; images are temporary (R-8)
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('receipt')),
  received_at TEXT NOT NULL,
  source TEXT NOT NULL,             -- 'telegram:<message_id>' or 'telegram:album:<media_group_id>'
  image_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL CHECK (status IN ('queued', 'read', 'unreadable', 'discarded')),
  keep_until TEXT,                  -- set only while queued (R-8 AC2)
  image_deleted_at TEXT
);

-- Truth: append-only ledger; only status may change
CREATE TABLE assertions (
  id INTEGER PRIMARY KEY,
  subject_type TEXT NOT NULL,       -- 'expense', 'purchase_line', 'document'...
  subject_id INTEGER,
  predicate TEXT NOT NULL,          -- 'total', 'merchant', 'category', 'line'...
  value_json TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('observed', 'declared', 'inferred', 'confirmed')),
  actor TEXT NOT NULL CHECK (actor IN ('principal', 'source', 'code', 'processor')),
  source TEXT NOT NULL,
  basis_json TEXT,                  -- what an inference rests on
  confidence REAL,
  valid_at TEXT,
  expires_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('current', 'confirmed', 'refuted', 'expired')),
  supersedes_id INTEGER REFERENCES assertions(id),
  confirms_id INTEGER REFERENCES assertions(id),   -- set only when mode = 'confirmed'
  created_at TEXT NOT NULL,
  CHECK ((mode = 'confirmed') = (confirms_id IS NOT NULL))
);

CREATE TRIGGER assertions_no_delete
BEFORE DELETE ON assertions
BEGIN
  SELECT RAISE(ABORT, 'assertions are append-only');
END;

CREATE TRIGGER assertions_status_only
BEFORE UPDATE ON assertions
WHEN NEW.id IS NOT OLD.id
  OR NEW.subject_type IS NOT OLD.subject_type
  OR NEW.subject_id IS NOT OLD.subject_id
  OR NEW.predicate IS NOT OLD.predicate
  OR NEW.value_json IS NOT OLD.value_json
  OR NEW.mode IS NOT OLD.mode
  OR NEW.actor IS NOT OLD.actor
  OR NEW.source IS NOT OLD.source
  OR NEW.basis_json IS NOT OLD.basis_json
  OR NEW.confidence IS NOT OLD.confidence
  OR NEW.valid_at IS NOT OLD.valid_at
  OR NEW.expires_at IS NOT OLD.expires_at
  OR NEW.supersedes_id IS NOT OLD.supersedes_id
  OR NEW.confirms_id IS NOT OLD.confirms_id
  OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'only assertions.status may change');
END;

-- Currently believed, with mode
CREATE TABLE expenses (
  id INTEGER PRIMARY KEY,
  merchant_id INTEGER REFERENCES entities(id),
  occurred_on TEXT NOT NULL,
  total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  category_id INTEGER REFERENCES categories(id),   -- NULL = uncategorized
  category_basis TEXT CHECK (category_basis IN ('declared', 'policy', 'inferred')),
  mode TEXT NOT NULL CHECK (mode IN ('declared', 'inferred', 'corroborated', 'confirmed')),
  document_id INTEGER REFERENCES documents(id),    -- NULL for text expenses
  status TEXT NOT NULL CHECK (status IN ('pending', 'current', 'refuted')),
  created_by_action_id INTEGER REFERENCES actions(id),
  created_at TEXT NOT NULL
);

CREATE TABLE purchase_lines (
  id INTEGER PRIMARY KEY,
  expense_id INTEGER NOT NULL REFERENCES expenses(id),
  product_name TEXT NOT NULL,       -- as printed on the receipt
  quantity REAL NOT NULL DEFAULT 1,
  amount_cents INTEGER NOT NULL
);

-- Work and knowledge
CREATE TABLE matters (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,              -- 'Keep my expenses'
  status TEXT NOT NULL CHECK (status IN ('open', 'active', 'waiting', 'resolved', 'abandoned')),
  opened_at TEXT NOT NULL,
  closed_at TEXT
);

CREATE TABLE policies (             -- declared only by the principal
  id INTEGER PRIMARY KEY,
  rule_json TEXT NOT NULL,          -- {"merchant": "Mercadona", "category": "supermercado"}
  declared_by_assertion_id INTEGER NOT NULL REFERENCES assertions(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

-- Operations
CREATE TABLE permissions (          -- granted only by the principal
  id INTEGER PRIMARY KEY,
  operation TEXT NOT NULL,          -- 'register_expense'
  conditions_json TEXT NOT NULL,    -- {"lines_sum_to_total": true, "category_basis": "policy"}
  limits_json TEXT,
  granted_at TEXT NOT NULL,
  expires_at TEXT,
  revoked_at TEXT
);

CREATE TABLE proposals (
  id INTEGER PRIMARY KEY,
  matter_id INTEGER REFERENCES matters(id),
  operation TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  basis_json TEXT,
  status TEXT NOT NULL CHECK (status IN ('proposed', 'authorized', 'asked', 'rejected', 'executed')),
  created_at TEXT NOT NULL
);

CREATE TABLE pending_decisions (
  id INTEGER PRIMARY KEY,
  proposal_id INTEGER REFERENCES proposals(id),
  question TEXT NOT NULL,
  options_json TEXT NOT NULL,       -- ["Apuntar", "Corregir", "Descartar"]
  status TEXT NOT NULL CHECK (status IN ('open', 'awaiting_text', 'answered', 'expired')),
  channel_ref TEXT,                 -- the message that shows it, e.g. 'telegram:<message_id>' (R-17 AC2)
  awaiting_since TEXT,              -- set while status = 'awaiting_text' (R-17 AC6)
  answer_assertion_id INTEGER REFERENCES assertions(id),
  created_at TEXT NOT NULL
);

-- At most one decision waits for text at a time (R-17 AC3)
CREATE UNIQUE INDEX one_awaiting_text
  ON pending_decisions (status) WHERE status = 'awaiting_text';

CREATE TABLE actions (
  id INTEGER PRIMARY KEY,
  proposal_id INTEGER NOT NULL REFERENCES proposals(id),
  authorized_by TEXT NOT NULL,      -- 'permission:<id>' or 'principal'
  executed_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('executed', 'verified', 'failed')),
  verification_assertion_id INTEGER REFERENCES assertions(id)
);

-- Read by the app-of-apps supermarket dashboard
CREATE VIEW supermarket_purchases AS
SELECT
  l.product_name AS producto,
  l.quantity     AS cantidad,
  l.amount_cents AS precio_cents,
  m.name         AS comercio,
  e.occurred_on  AS fecha,
  e.mode         AS modo
FROM purchase_lines l
JOIN expenses e   ON e.id = l.expense_id
JOIN entities m   ON m.id = e.merchant_id
JOIN categories c ON c.id = e.category_id
WHERE c.name = 'supermercado'
  AND e.status = 'current';
```

The daily AI budget (R-12) is counted in its own table, added by a later migration:

```sql
-- Daily AI budget (R-12): processor calls per day in TZ
CREATE TABLE ai_usage (
  day TEXT PRIMARY KEY,             -- 'YYYY-MM-DD' in TZ
  calls INTEGER NOT NULL,           -- processor calls counted that day (R-12 AC1)
  limit_notified INTEGER NOT NULL DEFAULT 0  -- 1 once S-10 was sent that day (R-12 AC2)
);
```

Conversation memory (R-23) keeps the erasable text outside the append-only ledger, added by a later migration:

```sql
-- Conversation memory (R-23): the text of each `memory` assertion, erased on a confirmed forget
CREATE TABLE memory_texts (
  assertion_id INTEGER PRIMARY KEY REFERENCES assertions(id),
  text TEXT NOT NULL,               -- the fact, as the processor worded it
  quote TEXT NOT NULL               -- the words of the message it rests on
);

-- FTS5 index of the memory text, kept in step with memory_texts by triggers
CREATE VIRTUAL TABLE memory_search USING fts5(
  text, content = 'memory_texts', content_rowid = 'assertion_id', tokenize = 'unicode61 remove_diacritics 2'
);
INSERT INTO memory_search (memory_search, rank) VALUES ('secure-delete', 1);

CREATE TRIGGER memory_texts_indexed AFTER INSERT ON memory_texts BEGIN
  INSERT INTO memory_search (rowid, text) VALUES (NEW.assertion_id, NEW.text);
END;

CREATE TRIGGER memory_texts_unindexed AFTER DELETE ON memory_texts BEGIN
  INSERT INTO memory_search (memory_search, rowid, text) VALUES ('delete', OLD.assertion_id, OLD.text);
END;
```

Reminders and tasks (R-25) are added by a later migration:

```sql
-- Reminders and tasks (R-25): each one rests on a `reminder` assertion declared by the principal
CREATE TABLE reminders (
  id INTEGER PRIMARY KEY,
  text TEXT NOT NULL,               -- what to remember, quoted from the principal's message
  due_at TEXT,                      -- next time to send it, UTC; NULL for a task
  recurrence_json TEXT,             -- {"freq": "weekly", "days": [1, 4], "time": "08:00"}; NULL when it happens once
  status TEXT NOT NULL CHECK (status IN ('pending', 'sent', 'done', 'cancelled')),
  declared_by_assertion_id INTEGER NOT NULL REFERENCES assertions(id),
  created_at TEXT NOT NULL,
  last_sent_at TEXT,
  closed_at TEXT,                   -- when it became sent, done or cancelled
  CHECK (recurrence_json IS NULL OR due_at IS NOT NULL)
);

-- The every-minute send (R-25 AC7) reads only pending reminders that have a time
CREATE INDEX reminders_due ON reminders (due_at) WHERE status = 'pending' AND due_at IS NOT NULL;
```

In `recurrence_json`, `freq` is `daily`, `weekly` with `days` (1 Monday to 7 Sunday) or `monthly` with `day` (1 to 31); `time` is local `HH:mm` in `TZ`.

The morning digest (R-26) needs no table for its permission, which lives in `permissions`; the days it was sent are added by a later migration:

```sql
-- Morning digest (R-26 AC6): one row per day it was handled (sent, or had nothing to send), so it is never sent twice
CREATE TABLE digest_sends (
  day TEXT PRIMARY KEY,             -- 'YYYY-MM-DD' in TZ
  sent_at TEXT NOT NULL
);
```

Migrations are versioned SQL files applied at startup. Seed data: the principal entity, the two categories, the "Keep my expenses" matter and the starting permission.

## 14. Technical architecture

### 14.1 Stack

| Piece | Choice |
| --- | --- |
| Language | TypeScript, Node 24 |
| Monorepo | pnpm workspaces |
| Core | Plain TypeScript with Zod; no provider dependencies |
| Store | SQLite with better-sqlite3 |
| Processor | pi-ai (`@earendil-works/pi-ai`, `complete()` with text and image content, no tools); API, subscription or local models through the same interface. The coding-agent SDK (`@earendil-works/pi-coding-agent`) is not used: it ships shell and file tools the processor must never have (R-14 AC3) |
| Telegram | grammY, long polling; the fake Telegram API for tests is reached through grammY's `apiRoot` option |
| Scheduler | In-process cron (weekly summary R-10, retention job R-19) |
| Tests | Vitest, fast-check |
| Lint and format | Biome |
| Containers | Docker and Docker Compose |
| Desktop (M6) | Tauri 2 with Rust, as in gentle-dot; macOS, and Windows without screen and computer control for now |

### 14.2 Repository layout

```
anomander/
├── docs/               # ontology, authority, workflows, data model, stack, decisions
├── odd/tasks/          # ODD feature documents (local only, git-ignored)
├── packages/core       # ontology, truth, authority; imports no provider
├── packages/daemon     # runtime: processors, providers, matter cycles, scheduler, migrations
├── packages/protocol   # types shared by the daemon and its front doors
├── apps/telegram       # first front door
├── apps/desktop        # the desktop app: a React window and a Tauri 2 shell in Rust (M6)
├── evals/receipts      # receipt evaluation set (images are local, not committed if personal)
├── evals/text          # text evaluation set (cases are local, never committed)
├── Dockerfile
├── compose.yaml
├── biome.json
├── LICENSE             # MIT
└── PRD.md
```

### 14.3 Processes

```mermaid
flowchart LR
    subgraph doors["Front doors"]
        TG["Telegram bot<br/>apps/telegram"]
        DESK["Desktop app<br/>apps/desktop"]
    end

    subgraph daemon["packages/daemon"]
        CYCLE["Matter cycle<br/>(expenses)"]
        SCHED["Scheduler<br/>(weekly summary)"]
        PROC["Processor<br/>(pi-ai)"]
    end

    subgraph core["packages/core"]
        TRUTH["Ontology and<br/>truth rules"]
        CONS["Consistency check"]
        AUTH["Authority check"]
    end

    DB[("SQLite ledger")]
    MODELS["Models<br/>API, subscription or local"]
    DASH["App-of-apps<br/>supermarket dashboard"]

    TG <-->|messages and buttons| CYCLE
    DESK <-->|local channel| CYCLE
    SCHED --> CYCLE
    CYCLE -->|context| PROC
    PROC <--> MODELS
    PROC -->|inferences and proposals only| CYCLE
    CYCLE --> CONS
    CYCLE --> AUTH
    CONS --> TRUTH
    AUTH --> TRUTH
    CYCLE -->|writes what core authorized| DB
    DASH -->|reads the view| DB
```

One Node process (the daemon) and one SQLite file. The Telegram front door runs in the same process in v1; the boundary between `packages/daemon` and `apps/telegram` is a module boundary, not a network one. Separate processes or a bus are added only when a real matter needs them.

### 14.4 Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | Bot token from @BotFather | required, unless the desktop app's channel is the only front door (R-28 AC5) |
| `ANOMANDER_PRINCIPAL_CHAT_ID` | The only chat the bot serves | required with `TELEGRAM_BOT_TOKEN` (R-28 AC5) |
| `ANOMANDER_DB_PATH` | SQLite file | `./data/anomander.db` |
| `ANOMANDER_MODEL` | Model for interpretation and writing | required (R-28 guides when unset) |
| `ANOMANDER_VISION_MODEL` | Model for reading receipts | required (R-28 guides when unset) |
| `ANOMANDER_DAILY_AI_CALL_LIMIT` | Daily processor call cap | `200` |
| `ANOMANDER_PROCESSOR_TIMEOUT_SECONDS` | Timeout of each processor call (R-22 AC2) | `60` |
| `ANOMANDER_WEEKLY_SUMMARY_CRON` | Weekly summary schedule | `0 20 * * 0` |
| `ANOMANDER_RETENTION_CRON` | Retention job schedule (R-19) | `0 3 * * *` |
| `ANOMANDER_INBOX_DIR` | Temporary folder for receipt images (R-8) | `./data/inbox` |
| `ANOMANDER_AUTH_PATH` | Model login credentials (R-27 AC5) | `./data/auth.json` |
| `ANOMANDER_LOCALE` | Language of the bot and of the model's replies: `es` or `en` | `es` |
| `TZ` | Time zone | `Europe/Madrid` |
| `ANOMANDER_CURRENCY` | The principal's currency (ISO 4217, any case, with two decimals: amounts are kept in hundredths): new expenses are written in it, the stored ones keep theirs, with no conversion (DK-25) | `EUR` |

Secrets live only in `.env`, which is git-ignored. `.env.example` lists every variable. Model credentials are not ANOMANDER variables: pi-ai reads each provider's own variable (for example `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`), which also goes in `.env`.

## 15. Testing strategy

| Type | What it proves | Example |
| --- | --- | --- |
| Unit (Vitest) | Core rules, no network or database | An inference is never confirmed without a confirmation or corroboration; the processor cannot create permissions |
| Property (fast-check) | Rules that must hold for any input | The consistency check accepts if and only if lines sum to the total |
| Contract | Each provider satisfies its capability interface | The receipt reader returns inferences with basis, never observations; uses recorded responses, no live model |
| Integration | Core with real SQLite in a temp file | A correction supersedes and refutes; the view returns its six columns |
| End to end (in-process) | The full cycle from message to record | A photo sent to a fake Telegram API ends up in `supermarket_purchases` |
| Receipt evaluation | How well the processor reads real receipts | A folder of receipts with expected totals and lines; reports the percentage read correctly per model and prompt |
| Text evaluation | How well the processor interprets real messages | A list of messages with the expected kind and fields (expense, reminder, done task, conversation…); each case runs several times and passes only if every run does |

The receipt and text evaluations are measurements, not pass/fail tests. It decides with data whether a new or local model reads as well as the current one.

Checks every feature document should run:

- `pnpm biome check .`
- `pnpm typecheck`
- `pnpm test`
- `pnpm eval:receipts` (when a processor or prompt changes)

## 16. Security, privacy and open source

- One principal per installation; anyone can deploy their own ANOMANDER.
- Nothing personal in the repository: expenses, categories, policies and permissions live in the local database; tokens and keys live in `.env`.
- The conversation (desktop PRD DK-16, R-16 AC3) lives only in the local database, for 90 days: one line per message, never an image, a capture or a text pasted for a login. "Borrar conversación", a confirmed forget (R-23 AC6, DK-14 AC4) and the retention job erase it for real (`secure_delete`, then a WAL checkpoint); a replaced memory (R-23 AC3) erases the turns where the principal said it, matched as whole words, the same way. Unlike the action history of DK-14, which keeps only the request and how it ended, it keeps the reply to a look at the screen, the end of a task on the computer and the final answer of a task with connections (what was read or what the tools answered); the capture itself is never stored. Its last turns go to the model provider with each message, as R-16 AC3 says.
- Providers are chosen at install time; the core assumes none.
- Receipt images leave the server only while being read by the configured vision model, and are deleted afterwards (R-8).
- The history of what ANOMANDER did (desktop PRD DK-14) lives only in the local database: the words of each task and how it ended, never a capture, a typed text, a tool's arguments or its results. A task with connections gets no remembered fact, since its read-only calls run without asking and go to third-party services (desktop PRD DK-14 AC1, DK-11 AC5; security audit of 2026-11-20).
- Backups (B5, R-29 AC1): every day, right after the retention job (R-19, so at startup and at `ANOMANDER_RETENTION_CRON`), the daemon copies the database with `VACUUM INTO` beside its file as `<db>.backup-daily-<yyyymmddThhmmssZ>`, mode `600`, at most once per UTC day, and keeps the 7 newest daily copies; the 3 copies taken before migrations are kept apart. A copy stamped after the current time (a clock that was once ahead, or one that is now behind) never counts as the copy of its day while its stamp is ahead, and it is the first deleted when copies are pruned, oldest-stamped first, but never more than the usual number per copy taken, and never the copy just taken. Limitation: such a copy is not deleted while the kept number is not exceeded, or while it waits behind other copies stamped ahead; once its day arrives it can stand for that day although it holds older data, for example when copies stamped on several days ahead remain and a daily run is missed (B52). When retention succeeds, the copy taken right after it holds nothing retention erased; when retention fails, the copy is still taken. What "Borrar conversación", a confirmed forget or "Olvidar" on a memory erases is erased from every copy too, daily and taken before a migration (R-23 AC7); a replaced memory's text, an erased action and what retention erased stay in the copies taken before until 7 newer daily copies replace them: 7 days when the daemon runs every day, longer when it does not, and in a copy taken before a migration until three newer migrations replace it. A copy that cannot be written is logged without its path and made at the next run; the daemon keeps running. A copy is written as `<name>.partial` and takes its name only once complete, so a daemon stopped while it copies leaves nothing that counts as the day's copy, and the next copy deletes what it left (B54). The copies sit on the same disk as the database: they recover a damaged file or a mistake, not a lost disk.
- Exports (R-29 AC3) are written under `exports/` in the data folder, folders with mode `700` and files with mode `600`, and are kept there until the principal deletes them: they are files the principal asked for, so no erase (R-23 AC7, DK-16) touches them. `/exportar` sends them to the principal's Telegram chat, so a copy of the ledger then also lives on Telegram's servers. In the CSV files a text starting with `=`, `+`, `-`, `@`, a tab or a carriage return, also behind spaces, zero-width characters (such as U+200B or U+FEFF) or the next-line character U+0085, or as the full-width `＝`, `＋`, `－`, `＠`, the small-form `﹦`, `﹢`, `﹣`, `﹫`, the minus sign `−` or the figure and en dashes `‒`, `–`, gets a leading `'`, so a spreadsheet never runs a name read from a receipt as a formula.
- The data folder, the database and the receipt images are readable by their owner only: the daemon creates folders with mode `700` and files with mode `600`. A folder or database that already exists keeps its mode.
- The ontology in `docs/` is the public specification: contributions must respect it, and any app can be built on it.
- `SECURITY.md` explains how to report vulnerabilities. `CONTRIBUTING.md` points to the ODD workflow.

## 17. Roadmap

| Milestone | Delivers | Requirements |
| --- | --- | --- |
| M0 Repository bootstrap | pnpm workspace, Biome, Vitest, MIT license, `.env.example`, Dockerfile and compose, `docs/` translated from this PRD, boundary test | R-15 AC2 |
| M1 Core and truth store | Ontology types, authority check, consistency check, migrations, seed data | R-4, R-5, R-6 AC5, R-7 AC3, R-14 |
| M2 Telegram text expenses | Principal-only bot, text expenses, verification reply, open conversation, text routing, unsupported inputs | R-1, R-2, R-9, R-16, R-17 AC5, R-20 (text and unsupported rows), R-21 |
| M3 Receipts | Receipt reading, albums, decisions with buttons, corrections, image retention and queue, AI budget, retention job, receipt evaluation set | R-3, R-6, R-7, R-8, R-12, R-17, R-19, R-20, R-22 |
| M3b Conversation memory | Recent turns as context, facts remembered from open conversation with epistemic modes, "qué sabes de mí", confirmed real forgetting | R-16 AC2, AC3, R-23 |
| M4 Summary, policies, categories and dashboard view | Weekly summary, policies and patterns, category creation, supermarket view | R-10, R-11, R-13, R-18 |
| M5 Capability layer and reminders | A generic capability layer for the text interpreter; reminders and tasks as its first capability | R-24, R-25 |
| M5c Morning digest | An opt-in morning digest, the second capability | R-26 |
| M5d Model login | Connecting the model with a subscription login, from Telegram or a terminal | R-15 AC3, R-27 |
| M5e Setup guide | `/start` and a guide to what `.env` still needs | R-17 AC8, R-28 |
| M5f Opt-in weekly summary | The weekly summary sent only after the principal asks for it, the third capability | R-10 AC5-AC8 |
| M5b Ledger read access | Read-only views and a token-guarded, GET-only HTTP API for other applications; an MCP server comes later | `docs/read-access-prd.md` (RA-1, RA-2), built |
| M6 Desktop | Tauri 2 Mac app with Rust (on Windows too, without a look at the screen or tasks on the computer for now), talking to the same daemon: chat, setup, menu bar and notch, a look at the screen, tasks on the computer, connections with OAuth, routing from the chat, memories and history, subscription login | `docs/desktop-prd.md` (DK-1 to DK-15), built; its status says what is still to try against real services. Not yet: a signed app others can download, the app without Telegram |

## 18. Suggested ODD feature documents

- `odd/tasks/repo-bootstrap.md` (M0)
- `odd/tasks/core-truth-store.md` (M1)
- `odd/tasks/telegram-text-expenses.md` (M2)
- `odd/tasks/receipt-expenses.md` (M3)
- `odd/tasks/weekly-summary-policies-view.md` (M4)
- `odd/tasks/m5-capabilities-reminders.md` (M5)
- `odd/tasks/morning-digest.md` (M5c)
- `odd/tasks/model-login.md` (M5d)

For each one, `L1` in `## Log` should be the request that starts it, and `## Specs` should quote the listed `R-#` and §12 strings verbatim.

## 19. Decisions on models and memory

- **Models first through a subscription or an API key.** `ANOMANDER_MODEL` and `ANOMANDER_VISION_MODEL` are chosen at install time; no specific model is hard-coded. Local models come later, possibly served from the principal's Windows machine (for example with Ollama) and reached over a private network. Because no local model is required at first, the daemon can run on a small always-on server.
- **The SQLite ledger is the only memory.** Everything ANOMANDER remembers, including open-conversation memory (R-23), lives in the assertion ledger with its mode and provenance; only a memory's erasable text sits beside it in `memory_texts`. Search uses SQLite FTS5 in the same file.
- **Engram is an external source, not ANOMANDER's memory.** If ANOMANDER ever reads what the principal's coding agents stored in Engram, it does so read-only, and each item enters the ledger as an assertion with source `engram` and the mode it deserves (usually inferred). ANOMANDER never writes to Engram, so personal data such as expenses never leaks into coding-agent memory.

## 20. Hosting

- **Development (M0 to M3):** the daemon runs locally on the principal's machine with `docker compose up`; Telegram long polling needs no public URL.
- **Production:** a small VPS with Docker and a persistent volume for the SQLite file, once the bot is ready to run 24/7. The provider is chosen at that point.
- The daemon binds to no public port in v1. The desktop app's channel listens on `127.0.0.1` only, behind a token (`docs/desktop-prd.md` DK-3). Any future front door that needs a public port goes behind HTTPS and authentication.
