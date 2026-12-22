# Sources, frozen

`npm run reference` reads these files and stops if one of them has changed. The servers never read them.

| File | What it is | License |
|---|---|---|
| `hp.obo` | Human Phenotype Ontology, release 2026-12-09, unchanged | [HPO license](https://hpo.jax.org/license): free to use with acknowledgement, with its version shown, and without changing its content |
| `cases/cases.json` | Signs, sex and diagnosis from 1,074 published, de-identified case reports, taken from [phenopacket-store](https://github.com/monarch-initiative/phenopacket-store) 0.1.28 | BSD-3-Clause, in `cases/LICENSE` |
| `cases/titles.json` | Titles of 370 of those papers, from the same source | BSD-3-Clause |

The order of the rows in `cases.json` decides which child lands in which sample registry. A new download has another order, so the file must not be made again.

This product uses the Human Phenotype Ontology (release 2026-12-09). Find out more at http://www.human-phenotype-ontology.org

Checksums (SHA-256) are in `backend/scripts/lib/cohort.ts`.
