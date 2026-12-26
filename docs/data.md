# Where the data comes from

No private patient data is used anywhere. Every child in the demo is either described in a published paper or made up, and the pages say which.

The papers are about people of any age. The demo calls each of them a child, also the woman of 25 on Fern's list whom [this paper](https://pubmed.ncbi.nlm.nih.gov/20979188/) describes. The files that we keep hold no ages.

| Data | Source | Used for |
|---|---|---|
| Names of signs and how they belong together | [Human Phenotype Ontology](https://hpo.jax.org/), release 2026-12-09, unchanged | Finding signs in a story, and comparing two children |
| Signs, sex and diagnosis from 1,074 published case reports, without names | [phenopacket-store](https://github.com/monarch-initiative/phenopacket-store) 0.1.28 | The lists of the registries, the measurements, and three of the children who ask |
| Two stories, four families and their wishes | Made up for this demo | The main walk through the demo |
| Six registries and their rules | Made up for this demo | Every registry. Their rules differ on purpose |

The files, their licences and their checksums are in [`backend/third_party/`](../backend/third_party/README.md).

## How the six lists were made

`npm run reference` works them out from the frozen files, and `npm run verify` checks that nobody changed them by hand ([`reference.ts`](../backend/scripts/lib/reference.ts)).

1. 350 diseases are described by at least two of the case reports. The person in the second report goes on a list. The one in the first report plays the child of a parent who asks.
2. These 350 people are dealt over six registries, 58 or 59 each, in a random order that is the same on every computer.
3. Two made-up children are added: one at Dahlia, and one at Elm who only joins during the demo.

At a desk, a published child is only "Child 12". The number, title and diagnosis of the paper open after the coordinator has decided, so that the decision rests on the signs.

## Who asks in the demo

| Name | Child | What it shows |
|---|---|---|
| `f1` | Made up | The whole way, from a story to a letter |
| `f2` | Made up | A question that stays sealed until a child joins |
| `p1`, `p2`, `p3` | From papers | Questions about real cases. Nobody opens a contact for them: behind a paper there is no family here |

Every desk also starts with three published questions of other families, so that it is never empty.

## The blind review

Aster has a second desk with 20 pairs from papers: ten of the same diagnosis and ten of different ones, in a mixed order. A reviewer decides on all 20 before any paper opens. Its purpose is to learn whether a trained person can tell a right pair from a wrong one with what the desk shows. No reviewer has done it yet.

## Acknowledgement

This service uses the Human Phenotype Ontology (release 2026-12-09). Find out more at http://www.human-phenotype-ontology.org
