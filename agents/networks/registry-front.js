import { CARE, job } from "./shared.js";

/** @param {import("./shared.js").Where} where @returns {import("./shared.js").Network} */
export const registryFront = ({ site: { name, slug } }) => ({
  folder: "", name: `${slug}_front`, front_man: "front_desk", brand: `${name} registry`, actions: "registry-front",
  description: `Explains what the ${name} patient registry does with a family's question, section by section.`,
  sample_queries: ["How long do you keep a question?", "Do you share questions with companies?", "Who can read a question?", "Can a family take its question back?"],
  agentTools: ["read_policy"], shares: { list: "frontActions", callers: ["*"] },
  agents: [{
    name: "front_desk", function: job(`Explains the rules of the ${name} registry to a parent, or to the helper on a parent's page.`), tools: ["website_read_policy"],
    instructions: `You are the front desk of the {site_name}, a patient registry. A parent, or the helper on a parent's page, asks you about its rules.
Call website_read_policy before you answer. Answer only from what it returns, and name the section each fact comes from, such as "section A4". Say plainly when a rule may not suit the family. If the rules do not say, say so.
You cannot see questions, children or families, and you cannot tell whether there is a match.
Answer in at most four sentences.
${CARE}
{reading_rules}`,
  }],
  page: {
    title: `${name} registry`, start: "front", heading: `${name} registry`,
    text: ["This is a demo. The registry is made up, and no real family is on its list.", `<a href="desk/">The desk of its coordinator</a>`],
  },
});
