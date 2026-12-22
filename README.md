# N of 2

**Helps parents of a child without a diagnosis ask many patient registries at once: is there another child like mine? The child's story never goes to a registry or to another family.**

**[Open the demo](https://n-of-2.vercel.app)** · [How it works](docs/architecture.md) · [Who sees what](docs/privacy.md) · [Limits](docs/limits.md) · [Data](docs/data.md) · [API](contract)

> Status: all eight sites are online, and the whole way from a question to a letter works there, with buttons and with agents. The pages have no design yet, and the agents have only been tested with a script in place of a real model.

## The problem

Geneticists call a condition seen in only one patient an ["N of 1"](https://pmc.ncbi.nlm.nih.gov/articles/PMC9674964/). One more unrelated patient, with a damaging variant in the same gene and overlapping signs, [can be enough for a diagnosis](https://pmc.ncbi.nlm.nih.gov/articles/PMC4610002/). N of 2 helps parents look for that second patient.

Children without a diagnosis are spread over many separate programmes. Eight of the eleven services in the [Matchmaker Exchange table](https://www.matchmakerexchange.org/participants.html) do not name patients among their users, so parents wait for a doctor with access. Where a family can take part itself, something about the child has to be searchable by strangers.

## What it does

```mermaid
flowchart LR
    P["Parent's page<br/>story becomes signs"] -->|signs only| R["Six registries<br/>each compares on its own server"]
    R -->|"always: received"| P
    R --> C["Coordinator<br/>reads a pair and decides"]
    C -->|"do these terms suit you?"| A["Asking family's home"]
    C -->|"do these terms suit you?"| B["Listed family's home"]
    A --> L["One letter<br/>opens in both homes"]
    B --> L
```

- **A parent** turns a story into signs, compares the rules of six registries, and asks the ones they trust. They can see what each registry holds and take the question back.
- **A registry** keeps the question sealed. Its coordinator only gets to read it when a child on the list is close.
- **Two families** hear of each other only after a coordinator has decided and both homes have accepted the same six terms for a first contact.

It does not diagnose, and it never says that nobody matches. That can't be proven, and [the matching misses about two of three true pairs](docs/limits.md#the-matching-misses-more-than-it-finds).

## Built on the open agentic web

Every family and every registry is a site of its own, with its own agents, address, database and key. Without that, a family has to publish its data, hand it to one central database, or wait for a doctor.

| Part | What it does here | Proof |
|---|---|---|
| [Agentic web specification](https://github.com/cognizant-ai-labs/agentic-web) | Sixteen public pages with nine agent networks | The contest's checker [passes all sixteen online](evidence/conformance.json) |
| Calls between sites | The parent's helper asks each registry's own agent about its rules. Two couriers carry a proposal to the doors of two homes | [`agents.spec.ts`](e2e/agents.spec.ts) |
| Consent | The page asks before another site's agent is called, and shows the exact words before a question is sent or taken back | [`agents.spec.ts`](e2e/agents.spec.ts) |
| Private data between agents | The key to a family's door never reaches a model | [`agents.spec.ts`](e2e/agents.spec.ts) reads every request to the model |
| The contest's runtime and builder | Used as published | [Fingerprints are compared](agents/official.test.ts) |
| The visitor's own AI key | It goes straight from the browser to the provider, by default [Otari](https://otari.ai). Without a key, a script on the site plays the same agents and says so | [`agents.spec.ts`](e2e/agents.spec.ts), [`model-proxy.test.ts`](backend/tests/model-proxy.test.ts). No real model has been called yet |

[More about the agents](agents/README.md).

## Try it

No account and no AI key is needed: without a key, a script answers in the chat. It knows the questions that the page suggests. Every visit is a private copy of the demo, and it lasts 72 hours.

1. Open https://n-of-2.vercel.app. Tick the signs of the girl in the story, or first type "Read my story and find the signs in it." in the chat. Then ask all six registries.
2. All six say that they have the question, sealed. Press "See what each registry holds of A1".
3. Go to the desk of Dahlia. Open the pair that waits there, look closer, and open a contact.
4. Ask both homes about the proposed terms until they agree. Then send the letter.
5. Go to the other family's page. The letter is there, and the first family has the same one.

On your own computer you need Node 24, Docker, and Chrome for the browser tests:

```sh
npm run setup    # installs, starts a local Postgres, creates and fills eight databases
npm run dev      # http://localhost:4101 to http://localhost:4108
```

## Check it

`npm run verify` runs every check from an empty start, in about three minutes. Stop `npm run dev` first. Each part also runs alone:

| Command | What it checks |
|---|---|
| `npm test` | The matching rule, the servers and the agents' actions |
| `npm run smoke` | One visit through all eight sites over plain HTTP |
| `npm run e2e` | Whole stories in Chrome, with buttons and with agents |
| `npm run conformance` | The contest's own checker, fetched at the commit in [`agents/official.json`](agents/official.json) |
| `npm run leak` | Whether an answer gives away that there is a match. [How it works](tools/leak-check/README.md), last run [on one computer](evidence/leak.json) and [online](evidence/leak-online.json) |
| `npm run measure` | How often the matching rule is right. [The numbers](evidence/matching.md) |

## Two tools to take along

- [`leak-check`](tools/leak-check/README.md) finds out whether a web service gives a hidden fact away by the words, headers or timing of its answers. It is one file without packages, for any site of your own.
- [`registry-kit`](tools/registry-kit/README.md) turns a spreadsheet of published children into one more sample registry on your computer, with a site, rules, a desk and agents of its own.

## What is real and what is made up

| Part | Status |
|---|---|
| Eight separate sites, signed requests between them, matching, talks about terms, letters | Real code, run by the tests over HTTP and in Chrome |
| 350 children on the registries' lists | Published, de-identified case reports. [Sources](docs/data.md) |
| The six registries, their rules, two stories and four families | Made up, and labelled on the pages |
| The assistant without an AI key | A script. It uses the agents' real tools, knows the suggested questions, and says that it is a script |
| The assistant with an AI key | The same agents, run by a real model. That has not been tried yet |
| Walking from the parent to the coordinator and to the other family | [Part of the demo](docs/limits.md#changing-seats-is-part-of-the-demo), not of real use |

## Others who work on this

Matching people without a diagnosis is not new. [Matchmaker Exchange](https://www.matchmakerexchange.org/) connects databases, and [PhenomeCentral](https://pmc.ncbi.nlm.nih.gov/articles/PMC7250153/) lets clinicians and scientists compare cases. [MyGene2](https://mygene2.org/MyGene2/faq) is open to families. [RarePairs](https://www.jmir.org/2020/9/e21849/), [unrare.me](https://pmc.ncbi.nlm.nih.gov/articles/PMC13179036/), [RareGuru](https://rareguru.com/) and [CarePlugin](https://solve.mit.edu/solutions/50758) bring patients together in one app.

We found none that combines these three: a family asks registries directly, each registry keeps its own data, and three parties have to agree before anybody is in touch.

## Credits

- Written from scratch for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/); the first commit is from 22 December 2026. `agents/runtime` and `agents/builder` are unchanged copies from the [contest's repository](https://github.com/cognizant-ai-labs/agentic-web), under Apache-2.0.
- This service uses the Human Phenotype Ontology (release 2026-12-09). Find out more at http://www.human-phenotype-ontology.org
- Case reports come from [phenopacket-store](https://github.com/monarch-initiative/phenopacket-store) 0.1.28, under BSD-3-Clause.

Licensed under [Apache-2.0](LICENSE).
