# Using Wastebook

## Set it up

```sh
curl -fsSL https://wastebook.vercel.app/install.sh | sh
```

You need Node.js 20 or newer, on macOS, Linux or WSL. The script connects every supported agent it finds. To choose them yourself, name them:

```sh
curl -fsSL https://wastebook.vercel.app/install.sh | sh -s -- claude codex
```

Then:

1. Restart agents that are already open.
2. In Codex, run `/hooks` and trust the new hooks. Codex skips them until you do.
3. Run `wastebook status` to see which agents are connected.

For an agent without hooks, go to your project and run `wastebook rules AGENTS.md`, or name the file your agent reads. The agent then follows the instructions by itself, and nothing enforces them.

## Commands for you

| Command | What it does |
| --- | --- |
| `wastebook` | Shows the ledger of this project. Add `--md` for a pull request, or `--json` for scripts |
| `wastebook note "…"` | Leaves a thought for the agent while it works, from any terminal |
| `wastebook check` | Says whether everything is closed and the evidence still holds |
| `wastebook polish "…"` | Cleans up a prompt to paste anywhere, using an agent you already have. Choose one with `--with codex` |
| `wastebook show <id>` | Prints the message as you sent it |
| `wastebook clear` | Forgets everything recorded in this project |
| `wastebook status` | Shows which agents are connected |
| `wastebook install`, `wastebook uninstall` | Connects or disconnects agents. Name them, or leave the names out for all |

## Commands for the agent

You never need to type these. They are here so you know what the agent is doing.

| Command | What it does |
| --- | --- |
| `wastebook write <message> --goal … --ask …` | Writes the clean copy of a message |
| `wastebook none <message>` | Marks a message that only needs a reply |
| `wastebook run -- <command>` | Runs a command and keeps the result as evidence |
| `wastebook quote <address> "exact words"` | Checks that a web page says something |
| `wastebook done <id> --run …` | Closes a request with [evidence](evidence.md) |
| `wastebook fact "…" --quote …` | Records a fact together with its evidence |
| `wastebook skip <id> "why"` | Closes a request that will not be done |
| `wastebook wait <id> "the question"` | Sets a request aside until you answer |

## Your data

Your messages and the list are in `.wastebook/` in each project, which git ignores. Nothing leaves your computer through Wastebook. Your agent sends what it reads to its model, as it always does.

## Update

Run the install command again. In Codex, trust the hooks again if it asks.

## Remove it

```sh
wastebook uninstall
```

This removes the hooks and the program, and leaves your other settings as they were. The `.wastebook/` folders stay until you delete them.

## When something is wrong

**Nothing happens when I send a message.** Short messages to an idle agent are left alone on purpose. Send one with two or three requests. Then check `wastebook status`, and restart the agent.

**The agent asks for permission every time.** Allow commands that start with `wastebook` in your agent's settings. In Claude Code the installer does this for the commands that only write to the list.

**The agent does not find the command.** Add `~/.local/bin` to your `PATH`.

**I want one session without it.** Start the agent with `WASTEBOOK_OFF=1`, for example `WASTEBOOK_OFF=1 claude`.

**Still stuck?** Look in `~/.local/share/wastebook/errors.log`, and [open an issue](https://github.com/superuserkalo/wastebook/issues).
