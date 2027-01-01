# Contributing

Thank you for helping. Small pull requests are easiest to review. For anything large, open an issue first, so you do not build something that will not be merged.

## Setup

You need Node.js 20 or newer. There is nothing to install.

```sh
npm test                       # everything, about ten seconds
node bin/wastebook.js help     # run your copy
node bin/wastebook.js install  # use your copy in your own agents
```

[docs/design.md](docs/design.md) explains the layout and the decisions.

## Where to send a change

- Hooks, adapters for agents, notes, and the stop check belong in [Loose Ends](https://github.com/superuserkalo/loose-ends). Do not edit `vendor/`, because CI compares it with the release.
- The brief, the evidence, the ledger and `polish` belong here.

## Ground rules

- No dependencies. People run this on every tool call, in every project, with their own rights. They should be able to read all of it.
- The ledger never says more than Wastebook saw for itself. If it was not checked, it is "stated".
- Every word in `src/profile.js` costs tokens in every session. Make it shorter if you can.
- Fix a bug together with a test that fails without the fix.

## Releasing

Change the version in `package.json`, describe the release in `CHANGELOG.md`, then push a tag such as `v0.1.1`. The workflow tests it and publishes the release.
