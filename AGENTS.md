# For coding agents

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/design.md](docs/design.md) first.

- Run `npm test` before you say you are finished.
- Do not add dependencies or a build step.
- Do not edit `vendor/`. Changes to hooks and adapters go to the Loose Ends repository.
- Do not run `install` or `uninstall` without a temporary `HOME`. They change the user's real agent settings.
- The ledger must never call something "checked" that Wastebook did not check itself.
