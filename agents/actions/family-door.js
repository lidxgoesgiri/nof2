import { BROWSER, no } from "../page/api.js";
import { NOTHING, register } from "./schema.js";

/** @param {typeof import("../page/api.js").BROWSER["call"]} call */
export const doorActions = call => [{
  name: "check_proposal", effect: "read", inputSchema: NOTHING, slyData: { reads: ["door_ref", "package"], writes: ["door_answer"] },
  description: "Ask this family's home whether a package of contact terms suits the family. The package and the key to the door arrive privately. Changes nothing.",
  execute: async (_, { slyData: { door_ref, package: terms } }) => {
    const [id, key] = typeof door_ref === "string" ? door_ref.split(".") : [];
    if (!id || !key || typeof terms !== "object" || Array.isArray(terms)) return no("nothing_to_check");
    const { ok, status, reason, retry_after, ...answer } = await call("GET", `/doors/${encodeURIComponent(id)}/check?${new URLSearchParams(terms)}`, undefined, { "X-Door-Token": key });
    if (!ok) return no(reason, { sly_data: { door_answer: { refused: reason } } });
    const { all_ok, answers, proposals_left } = answer;
    return { ok, all_ok, answers, proposals_left, sly_data: { door_answer: answer } };
  },
}];

/** @param {{ register: (action: object) => void }} actions */
export const registerActions = actions => register(actions, doorActions(BROWSER.call));
