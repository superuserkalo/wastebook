# Wastebook

Ramble at your coding agent and get checked work back.

Wastebook does three things, in every popular coding agent:

1. **It writes out what you meant.** Your message can be dictated, misspelled and full of second thoughts. The agent first turns it into a clean brief: the result you want, each separate request, what it found in your project, and what it had to assume.
2. **It catches what you add later.** Thoughts you send while the agent works join the list, and none get lost.
3. **It checks instead of trusting.** The agent cannot just say "done". Wastebook runs the test, reads the line or fetches the page itself, and notices when a later edit makes the evidence out of date.

```sh
curl -fsSL https://wastebook.vercel.app/install.sh | sh
```

It needs Node.js 20 or newer, on macOS, Linux or WSL. It has no dependencies, no account and no server. [Read the script](site/install.sh) before you run it. In Codex, run `/hooks` once afterwards and trust the new hooks.

## A real session

This was sent to Claude Code, with a note added while it worked:

> ok so um the card thing in the shop right, free shipping should start at a hundred no wait eighty, eighty euros, and uh also there should be like a discount code thing, SAVE10 takes ten percent off the total, before shipping obviously, and make sure theres tests for it, oh and the total is wrong sometimes with cents, like 0.1 and 0.2 you know that thing, fix that

> oh and rename FREE_SHIPPING_FROM to FREE_SHIPPING_MINIMUM

And this is the ledger it left behind:

```console
$ wastebook
Cart totals are right to the cent, with free shipping from 80 euros and a SAVE10 discount, covered by tests
  assumed The 80 euro threshold is checked against the total after the discount
  assumed Unknown codes give no discount; the code must be exactly SAVE10
  found   free shipping threshold is currently 50 (src/cart.js:1)
  found   total sums floating-point euros (src/cart.js:4)
  zdb.1   checked  Free shipping starts at 80 euros
                   ran npm test: passed in 469 ms
  zdb.2   checked  Discount code SAVE10 takes 10% off the total, before shipping
                   ran npm test: passed in 469 ms
  zdb.3   checked  Add tests for the discount code
                   ran npm test: passed in 469 ms
  zdb.4   checked  Fix totals being wrong with cents (0.1 + 0.2)
                   ran npm test: passed in 469 ms

The threshold constant has the new name
  found   the constant is declared here (src/cart.js:1)
  r78.1   checked  Rename FREE_SHIPPING_FROM to FREE_SHIPPING_MINIMUM
                   read src/cart.js:1: const FREE_SHIPPING_MINIMUM = 80;

5 requests: 5 checked
```

## Use it

Talk to your agent as you always do. These commands are for you:

| Command | What it does |
| --- | --- |
| `wastebook` | Shows the ledger. `--md` prints it for a pull request. |
| `wastebook note "…"` | Leaves a thought for the agent while it works, from any terminal. |
| `wastebook check` | Says whether everything is closed and the evidence still holds. |
| `wastebook polish "…"` | Cleans up a prompt to paste anywhere. It asks an agent you already have, so it needs no API key. |

For dictation on a Mac, `pbpaste | wastebook polish | pbcopy` cleans up what is on the clipboard.

## What counts as evidence

| Evidence | What Wastebook does | It stops counting when |
| --- | --- | --- |
| A command, such as `npm test` | Runs it and records the result | Code changes after it passed, or a later run fails |
| A line in a file | Reads the file and finds the text | The text is gone |
| A quote from a web page | Fetches the page and finds the words | Never. It is fetched once, and the ledger keeps the address |
| The agent's word | Records it as "stated", never as "checked" | It never counted |

[docs/evidence.md](docs/evidence.md) has the details.

## Agents

Hooks for Claude Code, Codex, Cursor, Copilot CLI, OpenCode, Gemini CLI, Antigravity, Pi, Droid and Devin. Instructions for anything else that reads an `AGENTS.md`. The adapters come from [Loose Ends](https://github.com/superuserkalo/loose-ends), and [its list](https://github.com/superuserkalo/loose-ends/blob/main/docs/agents.md) says how each one was tested. Wastebook itself was tried in a real session with Claude Code.

If you only want requests to stop getting lost, without the brief and the evidence, use Loose Ends alone. Do not install both: Wastebook contains it.

## Do you need it?

Not to make a strong agent finish more. In [a scripted test](https://github.com/superuserkalo/wastebook-skill/tree/main/experiment), Claude Code got 30 requests in rambling messages, some of them mid-task. It finished all 30 in every run, with and without Wastebook. With Claude Opus 5.6, Wastebook doubled the cost.

What you get for that is a record you can check: what the agent assumed, what was tested after the last edit, and what rests on its word. Long sessions and weaker agents have not been measured yet.

There is also [a version that is only a skill](https://github.com/superuserkalo/wastebook-skill), one text file with no program. It costs about a third as much extra, but the agent writes its own evidence.

## What it cannot do

- **It cannot tell whether a test is any good.** It knows that `npm test` passed after the last change. It does not know that the test covers your request. The ledger shows what was used as evidence so that you can judge.
- **It cannot stop an agent that insists.** An agent that makes no progress is let go after a few attempts, and you are told what is open.
- **It costs something.** About 260 tokens for each message that gets a brief, plus the commands the agent runs, and about a tenth of a second for each tool call. Short messages to an idle agent are left alone.

## The name

Merchants used to keep a waste book next to the till. Everything went in as it happened, in no order. Later it was copied out cleanly into the journal, and from there posted to the ledger, where it had to add up. In the 1770s the physicist Georg Christoph Lichtenberg named his own notebooks after it, and recommended the method to scholars.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

[MIT](LICENSE)
