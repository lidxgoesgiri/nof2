# The agents

Every site publishes its agents in the open format of the [agentic web specification](https://github.com/cognizant-ai-labs/agentic-web): a network file, a manifest, and the actions its agents may use. They run in the visitor's browser.

| Page | Network | What it does | Other sites it calls |
|---|---|---|---|
| Family home, `/` | `family_helper` | Finds the signs in a story, compares the rules of registries, asks them, takes a question back | The front desks of six registries |
| Family home, `/door/` | `family_door` | Says whether a package of contact terms suits the family | None |
| Registry, `/` | `aster_front` … `fern_front` | Explains the registry's rules, section by section | None |
| Registry, `/desk/` | `coordinator_desk` | Shows which pairs wait, writes a note about a pair, settles the terms of a first contact | The doors of the two homes |

The page asks on a card before an agent of another site is called, and stops some requests before that ([`guard.js`](page/guard.js), [why](../docs/security.md)). Sending a question and taking one back open a dialog that shows the exact words first. A verdict, a contact and a letter are buttons that no agent can press.

## Who plays the agents

The page sends every step of an agent to a model: its instructions, its tools and what they answered. With a visitor's own AI key that is the provider they chose. Without one it is a script on the site ([`script.ts`](../backend/src/llm/script.ts)). The manifest marks it with `mock: true`, so the page shows that no real model answers. The script recognises each agent by the first words of its instructions, calls the same tools, and knows the questions in `sample_queries`.

A site with a key of its own asks a model for those visitors. Its manifest says `publisher_funded: true` then. When that model does not answer, the script stands in, and after every answer the page says which of the two gave it ([`assistant.js`](page/assistant.js)).

## What stays out of the model

- The key to a family's door. It travels as `sly_data`, which the runtime keeps away from the model. Each courier carries the key to one door only.
- Names, question numbers and child numbers. Agents and people use short names such as `A1` and `P1`.
- Whether a registry has a close child. No page of a family ever learns that.

A package of terms and the answer to it travel as `sly_data` too. The models at both ends read them, because they have to put them into words, but no model can change what arrives. Which package comes next is worked out by fixed rules in [`page/package.js`](page/package.js), the same ones for the agents and for the button.

## Folders

| Folder | Holds |
|---|---|
| `networks/` | The four networks: instructions, tools and who may call whom |
| `actions/` | What the agents can do on a page, with tests |
| `page/` | The page's state, its rooms and buttons, the drawings, and the frame around the assistant. Agents and buttons work through the same state |
| `build.mjs` | Writes the public folders of one site and lets the contest's own script check them |
| `frame.mjs`, `landing.mjs`, `facts.mjs` | The HTML of every page, that of the front page, and the numbers in it with the files that prove them |
| `runtime/`, `builder/` | Copies of `runtime`, `scripts` and `templates` from `skills/agentify-website` in the contest repository, at commit `a54a1e499ad0f8166752795cb13210b87b4eb0e9`. Apache-2.0. They are not changed: [`official.test.ts`](official.test.ts) compares their fingerprints |

`node agents/build.mjs` with `SITE_ID=home-a` writes `frontend/dist`. `npm run dev` does this for all eight sites.
