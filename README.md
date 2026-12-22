# N of 2

**Helps parents of a child without a diagnosis ask many patient registries at once: is there another child like mine?**

> Status: in development. All eight sites work on your own computer. A family can ask six registries, see what each one holds, and take the question back. A coordinator can compare the question with a listed child, decide, settle the terms of a first contact with both homes, and send one letter that both families can read. Every step has a button, and [the agents](agents/README.md) can help with most of them. The pages have no design yet, and nothing is online yet.

## The name

Geneticists call a condition seen in only one patient an ["N of 1"](https://pmc.ncbi.nlm.nih.gov/articles/PMC9674964/). One more unrelated patient, with a damaging variant in the same gene and overlapping signs, [can be enough for a diagnosis](https://pmc.ncbi.nlm.nih.gov/articles/PMC4610002/). N of 2 helps parents look for that second patient.

## Who it is for

- Parents of a child without a diagnosis.
- Coordinators who run patient registries and decide which families to put in touch.

## What it does not do

- It does not diagnose.
- It uses no private patient data. The sample registries are built from published case reports. The families in the demo stories are fictional and labelled as such.

## Run it

One code base runs as eight separate sites: two family homes and six sample registries. Each has its own address, database and keys. You need Node 24, Docker, and Chrome for the browser tests. No model key is needed: without one, a script answers in the chat instead of a model.

```sh
npm run setup    # installs, starts a local Postgres, creates and fills eight databases
npm run dev      # http://localhost:4101 to http://localhost:4108
npm run verify   # every check, from an empty start, in about three minutes
```

`npm run verify` stops at the first thing that does not work. Each part also runs alone:

| Command | What it checks |
|---|---|
| `npm test` | The matching rule, the servers and the agents' actions |
| `npm run smoke` | One visit through all eight sites over plain HTTP |
| `npm run e2e` | Whole stories in Chrome, with buttons and with agents |
| `npm run conformance` | The contest's own checker, fetched from [its repository](https://github.com/cognizant-ai-labs/agentic-web) at the commit in [`agents/official.json`](agents/official.json). [Last run on all sixteen pages](evidence/conformance.json) |
| `npm run leak` | Whether an answer gives away that there is a match. [How it works](tools/leak-check/README.md), [last run](evidence/leak.json) |

The API of both kinds of site is described in [`contract/`](contract), written from the routes themselves.

Licensed under [Apache-2.0](LICENSE).

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
