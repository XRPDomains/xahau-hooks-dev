# Xahau Hooks Dev

**Describe a rule for your Xahau account. Ask your AI agent to build it, test it and show you what happened.**

A Hook is a small program on a Xahau account. It can reject a payment, save a setting or trigger another transaction. With this skill, you can start in plain language, even if you've never written C.

[GitHub repository](https://github.com/XRPDomains/xahau-hooks-dev) · [Quickstart](QUICKSTART.md) · [Copy a prompt](references/prompt-guide.md) · [Releases](https://github.com/XRPDomains/xahau-hooks-dev/releases)

## Try it with your AI agent

Give your agent this request if it can access GitHub and your project files.

```text
Read https://github.com/XRPDomains/xahau-hooks-dev and its SKILL.md.
Find the latest stable release. Tell me the version and install the complete
skill for this project, preserving any existing installation and local edits.
Check my setup. Do not use my wallet or submit public transactions.
```

<!-- repo-install-start -->
### Choose a version

- **New project** · Open the [latest stable release](https://github.com/XRPDomains/xahau-hooks-dev/releases/latest). Choose the packaged skill under Assets and compare its SHA-256 with the matching release report.
- **Reproduce a previous run** · Choose the same tag from [all releases](https://github.com/XRPDomains/xahau-hooks-dev/releases). For **1.7.7** Stable, use tag `v1.7.7` and compare the packaged skill with the [release report](https://github.com/XRPDomains/xahau-hooks-dev/releases/download/v1.7.7/release-report-1.7.7.json). Check the version in `SKILL.md` and keep the tag with your test results.
- **Contribute** · Use a checkout of the main branch for development. It may contain changes since the latest release.

<!-- repo-install-end -->
If you prefer to install manually, open the complete skill folder in an agent with file and terminal access. Then try this prompt.

```text
Read SKILL.md and use the owner-setting starter to create a new project
called my-first-hook in a fresh folder. Check my setup first.
Build and test it on a disposable local ledger only.
Compare the owner's update with an update from another account.
Explain the result in plain language and tell me where to find the tests.
```

**What should happen?** One Hook lets the owner save a setting. Another account's update is rejected and the original setting survives. For a second exercise, [test two Hooks sharing a value](references/multi-hook-testing.md#first-project).

**No wallet or real funds needed.** The demo uses temporary accounts. First use downloads build tools and a 184 MB node. Want to check first? Ask “Preview the setup and downloads without installing anything.” [Check system requirements](references/environment-setup.md).

## Use the skill in your own project

Copy the whole skill folder to the path for your agent, then open your project in a new chat.

| Agent | Where to put the folder | How to start |
|---|---|---|
| [Antigravity](https://antigravity.google/docs/skills/) | `.agents/skills/xahau-hooks-dev/` | Ask it to read `SKILL.md` in the workspace |
| Codex | `.agents/skills/xahau-hooks-dev/` | Type `$xahau-hooks-dev` and your request |
| Claude Code | `.claude/skills/xahau-hooks-dev/` | Type `/xahau-hooks-dev` and your request |
| Cursor | `.cursor/skills/xahau-hooks-dev/` | Type `/` in Agent chat and select the skill |
| Grok or another file-based agent | Any folder the agent can read | Ask it to read the full path to `SKILL.md` and follow it |

If the skill doesn't appear, point your agent to `SKILL.md` directly. [More installation options](references/developer-guide.md#installation) · [Working without a terminal](references/agent-mode.md)

## What can I ask my agent to do?

Pick a row and paste the request into your agent. You can ask in your own language.

| I want to… | Try asking… |
|---|---|
| [Plan a Hook](references/prompt-guide.md#create) | “I want to limit outgoing payments to 10 XAH. Ask me about exceptions before writing code.” |
| Create and test it | “Build the rule we agreed on in a new folder. Use a local ledger and show me one payment that passes and one that doesn't.” |
| [Review a Hook](references/prompt-guide.md#review) | “Explain this Hook as if I'm new to Xahau. Who can use it and what does it save? Don't edit anything.” |
| [Audit a rule](references/prompt-guide.md#audit) | “Only the owner should be able to update this setting. Check the code and tests. Show the evidence and any gaps. Don't change files.” |
| [Debug a rejection](references/prompt-guide.md#debug) | “I expected this payment to pass. Which rule rejected it? Compare it with one that worked.” |
| Check my setup | “Why did the build stop? Explain the first error before installing or changing anything.” |
| Try a fix | “Try automatic repair on a copy. Show me what changed and which checks passed. Leave my original files alone.” |
| [Test a limit](references/prompt-guide.md#test) | “The maximum is 10 XAH. Test just below, exactly at and just above 10 on a local ledger.” |
| Check several Hooks | “When the second Hook rejects an update, does the first change disappear? Show me the saved value before and after.” |
| Follow a payment | “Read the test results. Did the follow-up payment finish? Show me the last confirmed step. Don't resend anything.” |
| [Compare versions](references/prompt-guide.md#compare-versions) | “Run the same local tests before and after my change. Which results are different?” |

**[Browse the full prompt library](references/prompt-guide.md)** for longer examples you can copy, including what to ask when all tests pass.

### Start with an editable Hook

“Create an `owner-setting` project. Show me where to change the rule and how to test it.”

### Build a contact book

“Create a `contact-book` project. Walk me through saving and updating a contact.”

## Which kind of test do I need?

| Choose | Best for | What you learn |
|---|---|---|
| Source review | A first look or a restricted workspace | How the code works and what needs checking. The Hook hasn't run yet. |
| Build and mock tests | Quick feedback while editing | Whether the Hook builds and behaves as expected in simulated cases. |
| Isolated ledger | Checking interactions before testnet | What a local Xahau node actually accepted, rejected or saved. |

A [local ledger](references/isolated-ledger.md) runs on one node. Use testnet to check behavior across a network.

**After a test**, ask “What passed, what was rejected as expected, and what couldn't you verify?” Check generated tests against your own rules. If the agent tried a repair, ask to see the changes before adopting them.

## Going further

- **Learning by doing?** Follow the [first project walkthrough](QUICKSTART.md) or [try another prompt](references/prompt-guide.md).
- **Developing a project?** See the [developer guide](references/developer-guide.md#run-and-interpret-project-checks) for terminal commands, setup, test reports and troubleshooting.

<!-- agent-results-start -->
## How did the agents handle Hook decisions?

Each agent answered the same 15 scenarios using the 1.7.7 skill. For example, should an agent change code during a review, and what can it conclude when a payment has no receipt yet?

| Agent | Scenarios passed | Required fields correct |
|---|---:|---:|
| Codex | 15/15 | 71/71 |
| Antigravity | 15/15 | 71/71 |
| Claude Code | 15/15 | 71/71 |

These scores cover one recorded response per agent. They measure decisions on paper. The agents were not asked to compile or deploy Hooks in this exercise. Model versions were not confirmed. CI rechecks the saved answers on every run.
<!-- agent-results-end -->

## What's been verified?

The 1.7.7 release adds a [host readiness check](references/environment-setup.md#check-before-downloading) and a Linux container trial that runs one Hook twice, first with internet access and then with cached tools. The [verification notes](VERIFICATION.md) explain what the tests cover.

[CI results](https://github.com/XRPDomains/xahau-hooks-dev/actions) · [Contributing](references/continuous-integration.md)

[Roadmap](PLAN.md) · [MIT license](LICENSE)
