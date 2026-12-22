# N of 2

**Helps parents of a child without a diagnosis ask many patient registries at once: is there another child like mine?**

> Status: in development. The servers can ask registries, read back what each one holds, and take a question back. Coordinators can compare a question with a listed child, decide, settle the terms of a first contact with both homes, and send one letter that both families can read. There are no agents and no pages yet.

## The name

Geneticists call a condition seen in only one patient an ["N of 1"](https://pmc.ncbi.nlm.nih.gov/articles/PMC9674964/). One more unrelated patient, with a damaging variant in the same gene and overlapping signs, [can be enough for a diagnosis](https://pmc.ncbi.nlm.nih.gov/articles/PMC4610002/). N of 2 helps parents look for that second patient.

## Who it is for

- Parents of a child without a diagnosis.
- Coordinators who run patient registries and decide which families to put in touch.

## What it does not do

- It does not diagnose.
- It uses no private patient data. The sample registries are built from published case reports. The families in the demo stories are fictional and labelled as such.

## Run it

One code base runs as eight separate sites: two family homes and six sample registries. Each has its own address, database and keys. You need Node 24 and Docker. No model key is needed: without one, a script answers in the chat instead of a model.

```sh
npm run setup   # installs, starts a local Postgres, creates and fills eight databases
npm run dev     # http://localhost:4101 to http://localhost:4108
npm test
```

Licensed under [Apache-2.0](LICENSE).

Built for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
