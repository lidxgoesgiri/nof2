# How it works

One code base runs as eight sites: two family homes and six sample patient registries. Each site has its own address, database, signing key and agents. It knows about another site only what that site sends.

| Site | What it holds |
|---|---|
| Family home | The parent's requests, the copy each registry got, the family's wishes for a first contact, and its letters |
| Registry | Its own list of children, the questions it received, and what its coordinator decided |

`SITE_ID` decides which of the eight a copy of the code is. [`sites/directory.json`](../sites/directory.json) holds the address and the public key of each one. [`registry-kit`](../tools/registry-kit/README.md) adds one more registry to a copy of the project, from a list of published children. The agents of each site are described in [`agents/README.md`](../agents/README.md).

## What happens to a question

```mermaid
sequenceDiagram
    autonumber
    actor P as Parent
    participant A as Asking family's home
    participant R as Each chosen registry
    actor C as Coordinator
    participant B as Listed family's home
    P->>A: ticks 4 to 12 signs and the registries to ask
    A->>R: the signs, signed, under a random number per registry
    R-->>A: "received", the same answer for every question it keeps
    C->>R: opens the desk
    Note over R: only now is the question compared with the list
    C->>R: reads the pair and decides to look closer
    R->>A: opens a door, with a key of its own
    R->>B: opens another door, with another key
    C->>A: "do these six terms suit you?"
    C->>B: "do these six terms suit you?"
    Note over A,B: each home answers for its family, from wishes the other never sees
    C->>R: sends the letter
    R->>A: letter held, then opened
    R->>B: letter held, then opened
```

1. **The story becomes signs.** An agent on the parent's page looks for signs among the 4,839 signs of the body that have an everyday name in the Human Phenotype Ontology. The list ships with the page, so this search calls no server. The agent has to quote the words behind each sign, and code drops a quote that is not in the story ([`family-helper.js`](../agents/actions/family-helper.js)). The parent ticks the signs that are right.
2. **The parent asks.** One approval sends the ticked signs to the ticked registries. The story is not part of it. The same question shows the wishes by which this page answers in step 6. Where a window has no room for them, its button leads there before it can send anything. The home writes the request down before anything leaves. A copy without an answer is sent again under the same number, so a registry never holds it twice ([`asks.ts`](../backend/src/home/asks.ts)).
3. **The registry keeps it sealed.** It refuses only what it can see in the question itself: too few signs, or rules that have changed since the parent read them. Otherwise it answers "received". [Why that answer gives nothing away](privacy.md#why-received-tells-nothing).
4. **A coordinator opens the desk.** The registry compares its questions with its list at that moment ([`pairs.ts`](../backend/src/registry/pairs.ts)). The desk shows the pairs that pass the rule and a count of the questions that stay sealed. A child who joins the list later is compared with the old questions at the next look.
5. **The coordinator decides.** They see the signs of both children side by side, how many of the 350 published cases have each shared sign, and how often this rule is wrong. The verdict is "look closer", "not related" or "cannot tell". No agent has a tool for it.
6. **Two homes are asked about terms.** The registry opens one door at each home. A courier agent for each door carries the same package there: language, channel, who is present, what is shared first, photos, and pace. The agent behind the door says which terms suit its family and what the family would rather have. Fixed rules work out the next package ([`package.js`](../agents/page/package.js)). A home answers at most six different packages; settling takes five at most.
7. **One letter opens in two homes.** Both homes first hold the letter. Then the asking family's opens, then the other one ([`doors.ts`](../backend/src/registry/doors.ts)). A home refuses a letter under terms its family does not accept, or one that says more than was agreed.

Until the letter opens, the parent can take the question back. Every registry deletes it, and doors that were opened for it close.

## The matching rule

In the ontology, every sign belongs to wider groups. "Heat intolerance" belongs to "Abnormality of temperature regulation", for example. A group that few of the 350 published cases fall into weighs more than a common one.

Two children are as close as the rarest groups their signs share, averaged over all signs and in both directions. A registry shows a pair only when both of these hold:

- The child is the closest one in that registry's list.
- At most one of 347 reference questions, all about other diseases, comes as close to that child.

The rule is plain code without a model ([`match.ts`](../backend/src/reference/match.ts)), so the same question gets the same result every time. `npm run measure` counts [how often it is right](../evidence/matching.md), and sets it beside the well-known other ways to compare signs.

## Who may ask a server something

| Caller | Proves itself with | Reaches |
|---|---|---|
| A visitor's browser | A cookie for one site, one visit and one role | Only the rows of that visit |
| A home | A signature over the method, address, time, both sites and body | Only the questions it sent itself |
| A registry | The same kind of signature | Only the doors it opened itself |
| A courier | The key to one door | One family's answer to a package of terms |
| The nightly round | A secret of that site | Clean-up; it answers in numbers only |

Someone else's number gets the same "not found" as a number that does not exist. The routes and their answers are in [`contract/`](../contract), written from the code.

A visit is a private copy of the demo that lasts 72 hours. Going from one site to the next takes a link that works once, within five minutes, and only between the sites on the way of the demo ([`passes.ts`](../backend/src/platform/passes.ts)). The site you leave signs that link, so [these sites have to trust each other with your visit](limits.md#changing-seats-is-part-of-the-demo).

## How a page is made

Each page begins as plain HTML, written when its site is built ([`frame.mjs`](../agents/frame.mjs)). The front page says everything before any script runs. The other pages show their title and links, and say that the rest needs JavaScript. The numbers on the front page are read from the measurements while it is built, and the build stops when they no longer bear the sentence out ([`facts.mjs`](../agents/facts.mjs)).

A room is drawn by functions that return HTML. Whatever comes from a server, a visitor or an agent goes through one tag that escapes it ([`html.js`](../agents/page/html.js)). Then only what differs is changed on the page ([`patch.js`](../agents/page/patch.js)), so a comment that somebody is typing, and the place where they are, survive the answer of a slow registry.

Buttons and agents go through the same steps ([`home.js`](../agents/page/home.js), [`desk.js`](../agents/page/desk.js)). What an agent does stands on the page at once, and a button that is pressed twice counts once.

The contest's runtime asks about every other site on a card of its own, one after the other. Our page reads what its agents want before the runtime acts on it, waits for those that still think, and puts all of it on one card ([`consent.js`](../agents/page/consent.js)). A yes covers the sites and the words on that card until the assistant has answered. Whoever wants to choose gets the runtime's own card for each site. What a page never sends is stopped before any card is shown ([`guard.js`](../agents/page/guard.js), [more about security](security.md)).

On the front page the stylesheet does the moving, and a small script only measures and starts it ([`landing.js`](../agents/page/landing.js)). Its scenes follow the scrolling in browsers that can do that, and stand still and complete in the others.

## When something breaks

| What happens | What the visitor sees | What the code does |
|---|---|---|
| A registry does not answer | "On its way" on that envelope; the others go on | The same copy is sent again when the page looks, and once a night |
| A letter stops halfway | "The letter is on its way to both homes." at the desk; both homes show nothing, or the asking home shows its letter | The desk and the nightly round finish it. Until then nobody can send another one |
| The parent takes the question back at that moment | The question is gone | Both doors close and keep no letter |
| The visitor has no AI key | "A script on this site answers.", with a button for each question it knows | A script on the site plays the agents with their real tools ([`script.ts`](../backend/src/llm/script.ts)). Every step also has a button |
| A site pays for a model, and that is busy, silent for 20 seconds, or used up for the day | "A script answers for now." | The script takes over at the beginning of an agent's turn. It cannot finish what a model began, so in the middle of a turn the chat says to try again ([`proxy.ts`](../backend/src/llm/proxy.ts)) |
| The model behind a visitor's own key does not answer, or a limit is reached | A sentence that says so | Every step also has a button |
| The site itself does not answer | After 15 seconds at most: "This site did not answer.", with what to do next | The page keeps what was ticked and typed, and the same button works again |
| A script or a file of a page never comes | After 8 seconds: "This site did not answer.", and a button that loads the page again | The words are in the page from the start ([`frame.mjs`](../agents/frame.mjs)), and the one small script that runs first shows them ([`early.js`](../agents/page/early.js)) |

Each row has tests: [`asks.test.ts`](../backend/tests/asks.test.ts), [`interruptions.test.ts`](../backend/tests/interruptions.test.ts), [`model-proxy.test.ts`](../backend/tests/model-proxy.test.ts), [`family.spec.ts`](../e2e/family.spec.ts), [`desk.spec.ts`](../e2e/desk.spec.ts), [`pages.spec.ts`](../e2e/pages.spec.ts) and [`assistant.spec.ts`](../e2e/assistant.spec.ts).

## One site online

[`vercel.json`](../vercel.json) describes one project with two services: the public folders and the API. `npm run keys` makes the secrets of each site and writes only the public keys into the repository. `npm run release` builds all eight sites from the newest commit, updates their databases, uploads them, and walks one visit through them.

| Site | Address |
|---|---|
| The asking family's home | https://n-of-2.vercel.app |
| The other family's home | https://nof2-home-b.vercel.app |
| Registries | [Aster](https://nof2-aster.vercel.app), [Birch](https://nof2-birch.vercel.app), [Cedar](https://nof2-cedar.vercel.app), [Dahlia](https://nof2-dahlia.vercel.app), [Elm](https://nof2-elm.vercel.app), [Fern](https://nof2-fern.vercel.app) |

Each address answers `/api/v1/health` with the commit it runs.
