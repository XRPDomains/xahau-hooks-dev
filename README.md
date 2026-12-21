# Xahau Hooks Dev

**Describe a rule for your Xahau account. Ask your AI agent to build it, test it and show you what happened.**

A Hook is a small program on a Xahau account. It can reject a payment, save a setting or trigger another transaction. With this skill, you can start in plain language, even if you've never written C.

[Download **1.7.5**](https://github.com/XRPDomains/xahau-hooks-dev/releases/download/v1.7.5/xahau-hooks-dev-1.7.5.zip) · [Quickstart](QUICKSTART.md) · [Example prompts](#what-can-i-ask-my-agent-to-do) · [Release notes](https://github.com/XRPDomains/xahau-hooks-dev/releases/tag/v1.7.5)

## Try it with your AI agent

1. Extract the ZIP and open the whole `xahau-hooks-dev` folder in your agent.
2. Give the agent file and terminal access, then paste this prompt.

```text
Read SKILL.md and use the shared-state starter to create a new project
called my-first-hook in a fresh folder. Check my setup first.
Build and test it on a disposable local ledger only.
Show me what happens when the account saves 3 and then tries to save 10.
Explain the result in plain language and tell me where to find the tests.
```

**What should happen?** Two Hooks work together. The first saves a number. The second rejects numbers above 9. When you try 10, the whole update is undone and the stored value stays **3**. That rejection is a passing test. [See all four example cases](references/multi-hook-testing.md#first-project).

**No wallet or real funds needed.** The demo uses temporary accounts. First use downloads build tools and a 184 MB node. Want to check first? Ask “Preview the setup and downloads without installing anything.” [Check system requirements](references/environment-setup.md).

## Use the skill in your own project

Copy the whole skill folder to the path for your agent, then open your project in a new chat.

| Agent | Where to put the folder | How to start |
|---|---|---|
| Codex | `.agents/skills/xahau-hooks-dev/` | Type `$xahau-hooks-dev` and your request |
| Claude Code | `.claude/skills/xahau-hooks-dev/` | Type `/xahau-hooks-dev` and your request |
| Cursor | `.cursor/skills/xahau-hooks-dev/` | Type `/` in Agent chat and select the skill |
| Grok or another file-based agent | Any folder the agent can read | Ask it to read the full path to `SKILL.md` and follow it |

If the skill doesn't appear, point your agent to `SKILL.md` directly. [More installation options](references/developer-guide.md#installation) · [Working without a terminal](references/agent-mode.md)

## What can I ask my agent to do?

| Goal | Prompt to try | Learn more |
|---|---|---|
| Turn an idea into a Hook | “Only the owner can change my setting. Explain the rules before writing code.” | [Project examples](references/build-contracts.md) |
| Review existing code | “Who can change this value? Show me the relevant lines. Don't edit anything.” | [C review guide](references/c-essentials.md) |
| Find missing tests | “Try values just below, at and above my limit. Which cases are still missing?” | [Test generation](references/generate-chain.md) · [Coverage](references/test-coverage.md) |
| Test multiple Hooks | “Show me whether a rejected payment undoes both Hooks’ changes.” | [Shared state](references/multi-hook-testing.md) |
| Follow a payment | “Trace the payment across accounts. Which follow-up transactions completed?” | [Multi-account tests](references/payment-network.md) · [Callbacks](references/async-testing.md) |
| Fix a failed build | “Try a repair on a copy. Show the changes and rerun the same checks.” | [Automatic repair](references/build-diagnostics.md#automatic-compatibility-repair) |

### Start with an editable Hook

“Create an `owner-setting` project. Show me where to change the rule and how to test it.” [Build guide](references/agent-build.md).

### Build a contact book

“Create a `contact-book` project. Walk me through saving and updating a contact.” [Review a contact update](references/agent-build.md#review-a-contact-update).

## Which kind of test do I need?

| Choose | Best for | What you learn |
|---|---|---|
| Source review | A first look or a restricted workspace | How the code works and what needs checking. The Hook hasn't run yet. |
| Build and mock tests | Quick feedback while editing | Whether the Hook builds and behaves as expected in simulated cases. |
| Isolated ledger | Checking interactions before testnet | What a local Xahau node actually accepted, rejected or saved. |

A [local ledger](references/isolated-ledger.md) runs on one node. Use testnet to check behavior across a network.

**After a test**, ask “What passed, what was rejected as expected, and what couldn't you verify?” Check generated tests against your own rules. If the agent tried a repair, review `repair.json` before applying changes to your project.

<details>
<summary>Prefer the terminal? Show setup and commands</summary>

For local ledger tests use Linux x86_64 or Windows with Ubuntu WSL x86_64, Node.js 20.12+, npm, Python 3 and g++ with C++17 support. [Setup](references/environment-setup.md) · [Windows walkthrough](references/windows-first-hook.md) · [Common first-run errors](references/first-run-errors.md)

From the skill folder, create a demo in a new directory.

```sh
node scripts/test-project.mjs --new shared-state --project ../my-first-hook --ledger --summary
```

For repeat runs, remove `--new shared-state`. Add `--dry-run` to preview or `--repair` to try supported fixes.

[All test options](references/test-project.md) · [Build several Hooks](references/multi-handler.md) · [Developer guide](references/developer-guide.md)

</details>

## What's been verified?

[Version 1.7.5](VERIFICATION.md) · 202 installed tests passed. Of 110 examples, 90 passed the Guard checker unchanged and 20 passed after automatic repairs. The full ledger test used a separately reviewed copy.

[CI results](https://github.com/XRPDomains/xahau-hooks-dev/actions/runs/50741898684) · [ZIP checksum and release report](https://github.com/XRPDomains/xahau-hooks-dev/releases/download/v1.7.5/release-report-1.7.5.json) · [Contributing](references/continuous-integration.md)

[Roadmap](PLAN.md) · [MIT license](LICENSE)
