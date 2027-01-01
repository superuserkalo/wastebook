# Evidence

Evidence is something Wastebook saw for itself. What the agent says about its own work goes in the ledger too, but marked as the agent's word.

## A command

```sh
wastebook run -- npm test
# r-taw: passed. Use it as evidence with --run r-taw
wastebook done zdb.1 --run r-taw
```

Wastebook starts the command, passes its output through, and records the exit code. The run is refused as evidence if:

- it failed
- it ran before you asked for the thing it is meant to prove
- a file in the project changed after it finished

Changes to `.md`, `.txt`, `.rst` and `.adoc` files do not count, and neither does anything git ignores.

Runs of the same command in the same folder replace each other. If code changes after the tests passed, one new `wastebook run -- npm test` renews every request that relied on it. If that run fails, all of them lose their evidence.

## A line in a file

```sh
wastebook done r78.1 --file src/cart.js:1
wastebook done r78.1 --file src/cart.js --has "FREE_SHIPPING_MINIMUM = 80"
```

Wastebook reads the file and keeps the text. Before the agent stops, it looks again. The line may move, but the text has to be there. If the file has not changed since you asked, the ledger says so, because then it may prove nothing.

Only files inside the project can be used.

## A quote from a web page

```sh
wastebook quote https://example.com/docs/limits "100 requests per minute"
# q-h4n: the page says that. Use it as evidence with --quote q-h4n
wastebook fact "The API allows 100 requests a minute" --quote q-h4n
```

This is for facts about the outside world, which agents tend to remember wrongly. The words have to be on the page. Pages that build their text with JavaScript do not work, because Wastebook reads only what the server sends.

## The agent's word

```sh
wastebook done zdb.5 --stated "the animation needs a human eye"
```

Some things cannot be checked by a command. The request is closed, and the ledger shows `stated` and the reason.

## When the evidence is checked again

Each time the agent wants to stop, and whenever you run `wastebook check`. That command ends with exit code 1 if something is open or no longer holds, so a script can use it.

## The brief

`wastebook write` records the clean copy of a message. Each `--found` must point to a line that exists in the project, so an agent cannot fill a gap with a file it made up. Each `--assume` is shown to you. What the agent writes after the pointer is its own reading and is not checked.
