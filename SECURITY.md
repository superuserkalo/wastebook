# Security

Please report problems [privately on GitHub](https://github.com/superuserkalo/wastebook/security/advisories/new), not in a public issue. Expect an answer within a week. Only the newest release gets fixes.

## What to know

- The hooks run as you, on every message and every tool call, in every agent you connect.
- Your messages are stored word for word in `.wastebook/` in each project. The folder ignores itself in git. Nothing is sent anywhere. Remove the record with `wastebook clear`.
- Anyone who can write to that folder can put text in front of your agent. That is also true of every other file in the project.
- In Claude Code, the installer pre-approves the commands that only write to the record. `wastebook run` starts programs and `wastebook quote` reaches the network, so those are not pre-approved: your agent's own permission rules apply. If you allow `wastebook run` in general, you allow every command.
- `--file` reads only files inside the project, and refuses links that lead out of it.
