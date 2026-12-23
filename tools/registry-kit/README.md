# registry-kit

Adds one more sample registry to your copy of this project, from a list that you can write in a spreadsheet. The new registry has its own site, database, key, rules, coordinator's desk and agents, like the six that are already there.

You need the project [running on your computer](../../README.md#try-it) first. Then, with `npm run dev` stopped:

```sh
npm run registry -- Ginkgo tools/registry-kit/example.csv
npm run reset    # empties the local databases and fills them again
npm run dev      # Ginkgo is at http://localhost:4109
```

The family's page now offers seven registries. [`example.csv`](example.csv) holds eight published children with diseases of the muscles, nerves and brain. To see one of them come up, open http://localhost:4101/#question, choose "A child from a paper, PMID 19949040" under "Whose page is this?", tick its signs, ask Ginkgo, and go to its desk.

## The list

Save it as CSV in UTF-8 (Excel calls that "CSV UTF-8"), one child in each row. Commas, semicolons and tabs all work.

| Column | What goes in |
|---|---|
| `pmid` | The PubMed number of the paper that describes the child |
| `title` | The title of that paper |
| `diagnosis` | The published diagnosis with its number, such as `OMIM:620727 Ullrich congenital muscular dystrophy 1B` |
| `signs` | At least three signs of the body, with semicolons between them. Each is a code (`HP:0002650`), an official name (`Ptosis`) or an everyday one (`Drooping upper eyelid`) of the [Human Phenotype Ontology](https://hpo.jax.org/) |

Other columns may stay in the file. The kit does not copy them. No two children may have exactly the same signs: the desk shows the closest child, and of two such children neither is the closest.

When something is wrong, the kit writes nothing. It names every mistake with its row, and offers the nearest signs for a word it does not know:

```
Row 2: no sign is called "droopy eyes". Near it: Cat eye (HP:0000612), Red eye (HP:0025337), Drooping upper eyelid (HP:0000508), …
```

## Its rules

The new registry starts with a copy of Fern's rules, in `sites/reg-7/policy.json`. Change them there and start `npm run dev` again. The page, the agent and the server all read that file. A new text is a new version, and a question that a family asked under another version is refused.

## To undo it

```sh
git restore sites vercel.json
git clean -fd sites
npm run reset
```

This also takes back any other change of yours in `sites/` and in `vercel.json`.

## Before you use it

- **Only published children.** This demo has no consent form and no sign-in for coordinators ([limits](../../docs/limits.md#before-a-real-family-could-use-it)). Do not put a patient of your own on a list. The kit asks for a PubMed number, but it does not look the paper up.
- **Nine registries at most**, on one computer.
- **Lists of about 60 children** are what the matching was [measured](../../evidence/matching.md) with. Nobody has tried much longer ones.
- `npm test` passes with an added registry. The stories in Chrome are written for the first six, so `npm run e2e` and `npm run verify` do not.
- **Nothing goes online.** The kit writes down an address such as `nof2-ginkgo.vercel.app` for later, but that site does not exist until somebody creates and releases it.
