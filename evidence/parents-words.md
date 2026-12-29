# How many signs are found in what parents say

Written by `npm run words`. Do not edit.

Eight made-up children, each told in four languages. A text tells five signs in everyday words, one sentence for each. One more sentence is about a sign that the child does not have, and one says nothing about any sign. [Where the texts come from](../tools/parents-words/README.md).

A sign counts as found when it is the same one, or the one directly above or below it in the Human Phenotype Ontology.

## With the search alone

This is the search that the assistant uses on a family's page. It knows the official and the everyday English names of 4,839 signs.

| Language | Each sentence typed as it is | Every piece of it tried | Names to look through then, for one sentence |
|---|---|---|---|
| English | 17 of 40 | 19 of 40 | 20 |
| Indonesian | 0 of 40 | 0 of 40 | 0 |
| Spanish | 0 of 40 | 0 of 40 | 2 |
| French | 1 of 40 | 1 of 40 | 3 |

- **Typed as it is:** the sign is among the five that the search offers for the whole sentence.
- **Every piece of it tried:** the sign is among those that it offers for any one to five words in a row. Nobody types all of them and then knows the right name when it comes by, so this is the most that a search can do.

## With a language model

No model has read these texts yet.
