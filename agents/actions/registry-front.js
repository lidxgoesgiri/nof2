import { BROWSER, failed } from "../page/api.js";
import { NOTHING, register } from "./schema.js";

/** @param {typeof import("../page/api.js").BROWSER["call"]} call */
export const frontActions = call => [{
  name: "read_policy", effect: "read", inputSchema: NOTHING,
  description: "Read this registry's rules for questions, section by section, in the registry's own language. Changes nothing.",
  execute: async () => {
    const answer = await call("GET", "/policy");
    if (!answer.ok) return failed(answer);
    const { name, version, language, facts, sections, demo_note } = answer;
    return { ok: true, registry: name, version, language, facts, sections: sections.map(({ id, title, text }) => ({ id, title, text })), demo_note };
  },
}];

/** @param {{ register: (action: object) => void }} actions */
export const registerActions = actions => register(actions, frontActions(BROWSER.call));
