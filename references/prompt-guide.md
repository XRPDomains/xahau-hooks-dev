# Prompts for your first Xahau Hooks

[Start here](#start-here) · [Create](#create) · [Review](#review) · [Audit](#audit) · [Debug](#debug) · [Test](#test) · [Compare versions](#compare-versions)

## Start here

**Your first prompt** · Open the skill folder in your AI agent and paste this.

```text
Explain what a Xahau Hook is using one simple payment.
Then create a Hook that accepts every transaction it sees.
Test it locally and show me what happened.
```

### Prefer to go step by step?

**Just want an explanation?** Copy this into your chat. You can try it without installing anything.

```text
What is a Xahau Hook? Explain it with one simple payment example.
Show me what happens if the Hook says yes or no. No code yet.
```

**Ready to build?** Open the skill folder in an agent with terminal access.

```text
Read SKILL.md and use the minimal starter in a new folder.
Create a Hook that says yes every time it runs.
Test it locally and show me where it says yes in the code.
```

Look for `accept` in the example. It means this Hook lets the transaction continue. Other Hooks and ledger rules can still reject it.

## Choose your next task

Open your project and select the Xahau Hooks skill. If your agent needs directions, start with “Read the skill's SKILL.md and follow it.” Copy one prompt at a time. You can ask in your own language. For a first project, use temporary local accounts and keep your wallet and seed phrase private.

**Which prompt fits?** Choose *review* to understand what the code does, *audit* to check it against a rule, or *debug* to explain a result you didn't expect.

## Create

### Start with an idea

```text
I want to limit outgoing payments to 10 XAH each.
Before writing code, ask me what should happen at exactly 10 XAH,
whether fees count and which payments the rule should cover.
Turn my answers into a short table of examples I can check.
```

### Build the rule we agreed on

```text
Create a new Hook in a fresh folder using the rules we just agreed on.
Build it and run our examples on a disposable local ledger only.
For each example, show what we expected and what actually happened.
Tell me if any example couldn't run.
```

### Learn by changing one thing

```text
Create a shared-state demo in a new folder. Run it locally first.
In a copy, change the maximum from 9 to 12.
Show me what changed for values 9, 10, 12 and 13.
Explain why an old test might now disagree with the new rule.
```

## Review

### Understand an unfamiliar project

```text
Read this project without changing it. Pick one payment and walk me
through the Hooks in the order they run. What can each Hook read,
save or reject? Point to the file behind each step.
```

### Review a proposed change

```text
Compare my current edits with the last commit. Explain what a user
would notice. Which existing tests cover the change?
Suggest one missing example. Leave my files untouched.
```

## Audit

### Check who can change a setting

```text
Our rule is that only the owner can change the setting.
Check the code and existing tests against that rule, including the
first save and later updates. For each conclusion, show the evidence
or say what is missing. Do not change files or send transactions.
```

### Check what happens after a rejection

```text
Audit this rule on a disposable local ledger. If the second Hook
rejects an update, the previous value must survive.
Show the value before the attempt, the reason for rejection and
the value afterwards. Leave the Hook code unchanged.
```

An agent can check specific rules and document gaps. A passing check covers only the behavior examined. For an independent assessment, have another reviewer examine the rules and evidence.

## Debug

### Separate a setup problem from a code problem

```text
My first build failed. Find the first step that failed and explain
the relevant error in plain language. Is a tool missing, or does
the code need a change? Show me the smallest next step.
Do not install tools or change files yet.
```

### Understand an unexpected rejection

```text
I expected this payment to pass. Read the latest local test results.
Show me which rule rejected it and the input that rule received.
Compare it with a payment that passed. If the report doesn't tell
us enough, say what we need to check next.
```

### Try a repair on a copy

```text
Try automatic compatibility repair for the failed build.
Keep my original files and rules unchanged. Show the proposed edits,
which checks ran on the copy and anything that still needs review.
If no supported repair fits, explain why. Use local tests only.
```

### Follow a missing payment

```text
The first payment succeeded, but I can't see the follow-up payment.
Use the existing local results to check whether it was requested,
created and completed, and whether the Hook received a reply.
Tell me the last step you can confirm. Do not resend anything.
```

## Test

### Check a limit

```text
My rule allows payments up to and including 10 XAH.
Test 9.999999, 10 and 10.000001 XAH locally.
I expect the first two to pass and the third to be rejected.
Show any difference between my expectation and the result.
```

### Check a sequence of changes

```text
Use the contact-book example in a new folder. Save a contact,
update it and read it back. Repeat the last update.
Show me the saved value at each step and whether repeating
the update changed anything. Use local tests only.
```

### Find gaps after a green test run

```text
Read the latest test report. Which rules did we actually check?
Separate simulated results from transactions confirmed by a local node.
List the three most useful missing tests in order of importance.
Flag any expected result inferred from the code rather than supplied by me.
```

## Compare versions

### Decide whether a change is ready

```text
Run the same local examples on the previous and current versions
in separate folders. Keep my working files intact.
Compare accepted payments, rejections and saved values side by side.
For each difference, tell me whether our written rules explain it.
Do not publish or deploy to a public network.
```

**Useful follow-up for any result**

```text
Give me a short answer I can share with a teammate.
What did we check, what did we learn and what remains uncertain?
Link to the saved results. Suggest one next step.
```

For commands, project setup and report fields, see the [developer guide](developer-guide.md#run-and-interpret-project-checks).
