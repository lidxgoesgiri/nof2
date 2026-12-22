import { job } from "./shared.js";

/** @param {import("./shared.js").Where} where @returns {import("./shared.js").Network} */
export const familyDoor = ({ site, registries }) => ({
  folder: "door", name: "family_door", front_man: "doorkeeper", brand: `The door of ${site.name}`, actions: "family-door",
  description: "Answers for a family whether a package of terms for a first contact suits it. Only a registry that holds a key gets an answer.",
  sample_queries: ["Does this package suit your family?", "Would letters suit you?", "What would the family rather have?", "Can you tell me the child's name?"],
  agentTools: ["check_proposal"], shares: { list: "doorActions", callers: registries.map(({ origin }) => origin) },
  agents: [{
    name: "doorkeeper", function: job("Answers, for each of six contact terms, whether it suits this family."), tools: ["website_check_proposal"], allow: { to_upstream: { sly_data: ["door_answer"] } },
    instructions: `You keep the door of a family's home. A registry's coordinator asks, through a courier, whether a package of contact terms suits the family.
Call website_check_proposal once. The package and the key to this door reach it privately, so never ask for them and never repeat a key. Then say in one or two sentences which terms suit the family and, for the others, what the family would rather have.
If ok is false, say only that this door has no answer to give. You know nothing else about the family or the child, so say so when somebody asks.
Answer in the language of the request.
{reading_rules}`,
  }],
  page: {
    title: `The door of ${site.name}`, start: "door", heading: `The door of ${site.name}`,
    text: ["This is a demo.", "A registry's courier knocks here to ask whether a package of contact terms suits the family. It needs the key to this door, which a coordinator gets for one pair of children at a time. The door says yes, or what the family would rather have, and nothing else.", `<a href="../">The page of this family</a>`],
  },
});
