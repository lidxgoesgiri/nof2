import reference from "../../data/reference.json" with { type: "json" };
import { vocabulary } from "./hpo.ts";

/** The files that `npm run reference` writes, ready to use. */
export const REFERENCE = vocabulary(reference.version, reference.children, reference.terms);
