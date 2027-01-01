# Design

Wastebook is a profile for the [Loose Ends](https://github.com/superuserkalo/loose-ends) engine. Loose Ends supplies the hooks for each agent, the record on disk, and the rule that an agent may not stop while something is open. [Its design notes](https://github.com/superuserkalo/loose-ends/blob/main/docs/design.md) cover those. Wastebook adds the brief, the evidence and the ledger.

| Path | What it does |
| --- | --- |
| `src/profile.js` | The commands, and every word the agent reads |
| `src/evidence.js` | Runs commands, reads files and pages, and checks them again |
| `src/report.js` | The ledger as text and Markdown |
| `src/polish.js` | Cleaning up a prompt outside an agent |
| `vendor/loose-ends/` | A copy of a Loose Ends release |

## Decisions

**The agent writes the brief.** It already has your project open, so it can look up what you left out. A separate model in front of it would have to guess. Hooks in most agents cannot replace your message anyway, only add to it, so your own words always reach the agent as well.

**The tool gathers the evidence.** Reading the agent's own log of its tool calls would be simpler, but every agent logs differently, and some do not report whether a command failed. `wastebook run` works the same everywhere.

**Out of date means "a file changed after the run".** It compares times, not contents. That is quick, works without git, and is not confused by a commit. It can ask for one test run too many, and it does not notice a deleted file.

**`run` and `quote` are never pre-approved.** They can start any program and reach any address. The agent's own permission rules have to apply.

**Loose Ends is copied in, not installed.** npm no longer installs from GitHub addresses by default, and this way one download contains everything. CI checks that the copy matches the release.

## Updating Loose Ends

Change `looseEnds` in `package.json` to the new version and run `npm run vendor`. While you work on both, `npm run vendor -- ../loose-ends` copies your local folder.
