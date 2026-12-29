# N of 2

![A paper house with the flap of an envelope as its roof, and six closed envelopes that all say "Received". Above them: Is there another child like mine?](frontend/social.png)

**Helps parents of a child without a diagnosis ask many patient registries at once: is there another child like mine? The child's story never goes to a registry or to another family.**

**[Open the demo](https://n-of-2.vercel.app)** · [How it works](docs/architecture.md) · [Who sees what](docs/privacy.md) · [Security](docs/security.md) · [Limits](docs/limits.md) · [Data](docs/data.md) · [API](contract)

> Status: all eight sites are online, and the whole way from a question to a letter works there, with buttons and with agents. The agents have only been tested with a script in place of a real model.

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

The families in the main story are made up. After it, the demo leads to a real pair. In 2010, doctors in Berlin wrote about [a woman of 25](https://pubmed.ncbi.nlm.nih.gov/20979188/). In 2014, doctors in Liège wrote about [a girl of 16](https://pubmed.ncbi.nlm.nih.gov/24613577/) with the same rare syndrome. When the girl asks, a coordinator at Fern sees the two side by side: eight of her nine signs are the same.

It does not diagnose, and it never says that nobody matches. That can't be proven, and [the matching misses about two of three true pairs](docs/limits.md#the-matching-misses-more-than-it-finds).

## Built on the open agentic web

Every family and every registry is a site of its own, with its own agents, address, database and key. Without that, a family has to publish its data, hand it to one central database, or wait for a doctor.

| Part | What it does here | Proof |
|---|---|---|
| [Agentic web specification](https://github.com/cognizant-ai-labs/agentic-web) | Sixteen public pages with nine agent networks | The contest's checker [passes all sixteen online](evidence/conformance.json) |
| Calls between sites | The parent's helper asks each registry's own agent about its rules. Two couriers carry a proposal to the doors of two homes | [`agents.spec.ts`](e2e/agents.spec.ts) |
| Consent | The page asks before another site's agent is called. When six are wanted at once, one card names each site, its address and the words it gets. The exact signs are shown before a question is sent, with the wishes by which the page later answers a registry | [`agents.spec.ts`](e2e/agents.spec.ts), [`consent.test.ts`](agents/page/consent.test.ts) |
| Hostile text | A registry could write orders to the model into its rules. The page itself stops a request that holds words of the story, or that goes to a site it does not know, before anybody is asked. [What else could go wrong](docs/security.md) | [`guard.spec.ts`](e2e/guard.spec.ts) plays a model that works for somebody else |
| Reading a story | Parents don't speak in the names of signs. The page's own search finds 17 of 40 signs when a parent's English sentences are typed in, and at most one in Indonesian, Spanish or French. The others need somebody who understands the words: that is the agent's part | [The texts and the numbers](evidence/parents-words.md). No real model has read them yet |
| Private data between agents | The key to a family's door never reaches a model | [`agents.spec.ts`](e2e/agents.spec.ts) reads every request to the model |
| The contest's runtime and builder | Used as published | [Fingerprints are compared](agents/official.test.ts) |
| The visitor's own AI key | It goes straight from the browser to the provider, by default [Otari](https://otari.ai). Without a key, a script on the site plays the same agents and says so | [`guard.spec.ts`](e2e/guard.spec.ts), [`agents.spec.ts`](e2e/agents.spec.ts), [`model-proxy.test.ts`](backend/tests/model-proxy.test.ts). No real model has been called yet |

[More about the agents](agents/README.md).

## Why the pages look like this

A family's home is drawn as a paper house, and its roof is the flap of an envelope. Open, it is a home. Closed, it is a question that nobody has read.

- **Six answers look the same on purpose.** Every registry that keeps a question says "received", so every envelope closes in the same way, in the order of the list. Only a letter opens one of them again. [Why that tells nothing](docs/privacy.md#why-received-tells-nothing).
- **Motion explains a step, then it stops.** The front page shows the way from a story to a letter while somebody scrolls. "Pause motion" is on every page. Without motion, or without JavaScript, every scene stands there complete.
- **A keyboard is enough.** [The whole demo runs with Tab and Enter alone](e2e/access.spec.ts), also in a window of 320 by 256 pixels, and axe finds nothing serious at any step. [Where nobody has tried it yet](docs/limits.md#only-chrome-has-shown-these-pages).
- **Plain HTML, CSS and JavaScript.** There is no framework to load: with a processor made four times slower and a slow connection, the front page shows its title [after 1.5 seconds](evidence/speed.json). [How the pages are made](docs/architecture.md#how-a-page-is-made).

## Try it

No account and no AI key is needed: without a key, a script answers in the chat. It knows the questions that the page suggests. Every visit is a private copy of the demo, and it lasts 72 hours. Where there is a yellow button, it is the next step.

1. Open https://n-of-2.vercel.app and press "Open the demo". You now sit in the place of a made-up parent, with the story of a girl in front of you.
2. Press "Find the signs in this story". Tick the seven marked signs and all six registries, and ask them. A dialog shows exactly what leaves the page.
3. All six say "Received", and the page says what happens next. "See what each registry holds of A1" reads it back from each of them.
4. Press "Sit at Dahlia's desk". You are a coordinator now. Open P1, look closer, and open a contact.
5. Ask both homes about the proposed terms until they agree. Then send the letter.
6. Press "Read the letter as the parent". You are back where you began: the letter is there, and below it one page to print for the child's doctor, with the medical name of each sign. From the desk, "Open the other family's page" shows the same letter in the second home.

On your own computer you need Node 24, Docker, and Chrome for the browser tests:

```sh
npm run setup    # installs, starts a local Postgres, creates and fills eight databases
npm run dev      # http://localhost:4101 to http://localhost:4108
```

## Check it

`npm run verify` runs every check from an empty start, in about ten minutes. Stop `npm run dev` first. Each part also runs alone:

| Command | What it checks |
|---|---|
| `npm test` | The matching rule, the servers and the agents' actions |
| `npm run smoke` | One visit through all eight sites over plain HTTP |
| `npm run e2e` | Whole stories in Chrome, with buttons, with agents, and with the keyboard alone |
| `npm run conformance` | The contest's own checker, fetched at the commit in [`agents/official.json`](agents/official.json) |
| `npm run leak` | Whether an answer gives away that there is a match. [How it works](tools/leak-check/README.md), last run [on one computer](evidence/leak.json) and [online](evidence/leak-online.json) |
| `npm run model` | The agents with a real language model: seven talks, each checked by a program, with your own `MODEL_KEY` in `.env`. **Not run yet.** `npm run model -- --script` tries the talks themselves, with our script in the model's place. With `--words` the model reads 32 made-up texts in four languages instead, and the signs it finds are counted |
| `npm run words` | How many signs the page's search finds in the same texts without a model. [The numbers](evidence/parents-words.md) |
| `npm run speed` | How fast and how smooth the front page is on a middling phone, as far as one computer can play that. The sites have to run. [Last run](evidence/speed.json) |
| `npm run measure` | How often the matching rule is right, beside other rules and with growing lists. [The numbers](evidence/matching.md) |

## Three tools to take along

- [`leak-check`](tools/leak-check/README.md) finds out whether a web service gives a hidden fact away by the words, headers or timing of its answers. It is one file without packages, for any site of your own.
- [`registry-kit`](tools/registry-kit/README.md) turns a spreadsheet of published children into one more sample registry on your computer, with a site, rules, a desk and agents of its own.
- [`parents-words`](tools/parents-words/README.md) is a set of 32 short texts in four languages, in which parents describe a child in their own words, with the medical signs that each sentence tells. It counts how well a program finds them.

## What is real and what is made up

| Part | Status |
|---|---|
| Eight separate sites, signed requests between them, matching, talks about terms, letters | Real code, run by the tests over HTTP and in Chrome |
| 350 people on the registries' lists | Published, de-identified case reports. The demo calls all of them children, also [those who were grown up](docs/data.md) when their doctors wrote about them |
| The six registries, their rules, two stories and four families | Made up, and labelled on the pages |
| The assistant without an AI key | A script. It uses the agents' real tools, knows the suggested questions, and says that it is a script |
| The assistant with an AI key | The same agents, run by a real model. That has not been tried yet |
| Walking from the parent to the coordinator, back, and to the other family | [Part of the demo](docs/limits.md#changing-seats-is-part-of-the-demo), not of real use |

## Others who work on this

Matching people without a diagnosis is not new. [Matchmaker Exchange](https://www.matchmakerexchange.org/) connects databases, and [PhenomeCentral](https://pmc.ncbi.nlm.nih.gov/articles/PMC7250153/) lets clinicians and scientists compare cases. [MyGene2](https://mygene2.org/MyGene2/faq) is open to families. [RarePairs](https://www.jmir.org/2020/9/e21849/), [unrare.me](https://pmc.ncbi.nlm.nih.gov/articles/PMC13179036/), [RareGuru](https://rareguru.com/) and [CarePlugin](https://solve.mit.edu/solutions/50758) bring patients together in one app.

We found none that combines these three: a family asks registries directly, each registry keeps its own data, and three parties have to agree before anybody is in touch.

## Credits

- Written from scratch for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/); the first commit is from 22 December 2026. `agents/runtime` and `agents/builder` are unchanged copies from the [contest's repository](https://github.com/cognizant-ai-labs/agentic-web), under Apache-2.0.
- This service uses the Human Phenotype Ontology (release 2026-12-09). Find out more at http://www.human-phenotype-ontology.org
- Case reports come from [phenopacket-store](https://github.com/monarch-initiative/phenopacket-store) 0.1.28, under BSD-3-Clause.
- The typefaces are [Besley](https://github.com/indestructible-type/Besley) and [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next), under the SIL Open Font License. Their licences lie beside them in [`frontend/fonts`](frontend/fonts).
- The icons are from [Lucide](https://lucide.dev), under the ISC License, and some of them come from Feather, under the MIT License. Both are in [`frontend/icons-LICENSE.txt`](frontend/icons-LICENSE.txt).

Licensed under [Apache-2.0](LICENSE).
