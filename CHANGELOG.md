# Changelog

## 0.1.2

- `wastebook --json` and `wastebook --md` work without the word `list`, as documented.
- `wastebook list --json`, `wastebook list --md`, and `wastebook` in a project without a record no longer end with an error after printing.

## 0.1.1

- Uses Loose Ends 0.1.2. The record's file name can no longer be predicted, so a repository cannot make git commit your messages. Records from 0.1.0 are ignored.

## 0.1.0

The first release.

- Turns a rough message into a brief: the goal, each request, what the project says, and what was assumed.
- Closes a request only with evidence Wastebook gathered itself, or marks it as the agent's word.
- Notices when a later edit makes evidence out of date.
- Checks facts from web pages word for word.
- `wastebook polish` for prompts outside an agent.
- Catches messages sent mid-task, and connects to ten agents, through Loose Ends 0.1.1.
