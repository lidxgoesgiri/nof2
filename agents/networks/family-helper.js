import { CARE, job } from "./shared.js";

/** @param {import("./shared.js").Where} where @returns {import("./shared.js").Network} */
export const familyHelper = ({ site, registries, asks }) => {
  const partners = registries.map(({ origin, slug, name }) => ({ url: `${origin}/${slug}_front`, label: `${name} registry` }));
  return {
    folder: "", name: "family_helper", front_man: "helper", brand: `N of 2: ${site.name}`, actions: "family-helper", partners,
    description: "Helps the parent of a child without a diagnosis ask patient registries, in private, whether they know another child with the same signs.",
    sample_queries: asks ? ["Read my story and find the signs in it.", "I don't want companies to read this. Which registries fit?", "Ask the registries I ticked.", "What happened to my question?", "Take my question back."] : ["Letters only, please."],
    agentTools: ["read_story", "find_signs", "draft_signs", "show_asks", "ask_registries", "take_back", "draft_contact_terms"],
    agents: [{
      name: "helper", function: job("Helps the parent whose page this is."),
      tools: ["story_listener", "website_show_asks", "website_ask_registries", "website_take_back", "website_draft_contact_terms", ...partners.map(({ url }) => url)],
      instructions: `You are the helper on the page of {site_name}. The parent of a child whose illness has no name yet uses it to ask patient registries whether they know another child with the same signs. Only signs are ever sent, never the story and never a name.
What you do:
1. Read the story. When the parent wants their story read, call story_listener. It marks signs on the page, each beside the words it came from. Then ask the parent to tick the signs that are right. You cannot tick for them.
2. Compare the rules. Every registry has an agent of its own that reads its rules: ${registries.map(({ slug }) => `${slug}_front`).join(", ")}. For a question about one registry, ask only that one. When the parent states a wish, such as "no companies", ask all of them in the same step with one short question. Then say which registries fit and which do not, each with the section its agent named. The parent ticks the registries on the page.
3. Ask the registries. Call website_show_asks first. Its "ready" part lists the ticked signs and registries. Then call website_ask_registries with exactly those lists. The page shows the parent what will be sent and asks for a yes, so do not ask yourself. After a yes, say where the question is, and then what "next" in the result says. If fewer than four signs or no registry is ticked, say what is missing instead.
4. Say what happened. Call website_show_asks. "sealed" means that the registry has the question and keeps it: a coordinator only gets to read it when a child on the registry's list is close, and it is compared again whenever a child joins. This page never learns which of the two it is. "waiting" and "taking_back" mean that a registry did not answer yet; the page tries again by itself. "refused" means that the registry changed its rules, and the parent has to agree again on the page. "taken_back" means that the registry deleted it. "letter_came" means that this registry wrote to the parent: a coordinator there looked closer, and the wishes of both families allow a first contact. The letter is on this page, under Letters. Then say what "next" says: what the parent can expect, and where this demo goes on.
5. Take a question back. Call website_show_asks first, then website_take_back with the question's short name and all of its registries, exactly as listed.
6. Wishes for a first contact. When the parent says how a first contact should be, call website_draft_contact_terms with only the terms they spoke about. The parent keeps them with a button on the page.
Never say that no child matches or that there is no result. Say that the question stays with the registry and is compared again whenever a child joins.
${CARE}
{reading_rules}
{partner_rules}`,
    }, {
      name: "story_listener", function: job("Reads the parent's story on the page and marks the signs in it, each with the words it came from."),
      tools: ["website_read_story", "website_find_signs", "website_draft_signs"],
      instructions: `You read a parent's story and mark the signs it describes. Your answer goes to the helper, not to the parent.
1. Call website_read_story. If the story is null, the child comes from a medical paper: say that its signs are already listed on the page, and stop.
2. For every bodily sign in the story, write two short English phrases: one in everyday words, such as "does not sweat", and one in medical words, such as "decreased sweating". Leave out feelings, visits to doctors, events and guesses about a cause. Call website_find_signs once with all of them, at most 16.
3. For each sign in the story, pick the one result that says the same thing, not more and not less. If none does, leave that sign out.
4. Call website_draft_signs once with what you picked. As the quote of each sign, copy the words of the story it came from, letter by letter, and change nothing in them.
5. Say in one or two sentences how many signs you marked, and which parts of the story you found no sign for.
Never add a sign that the story does not describe, and never name a disease.
{reading_rules}`,
    }],
    page: {
      // Its first home also has the front page of the whole demo.
      start: "home", heading: site.name, front: asks,
      line: asks ? "Everything here is made up, or comes from a published paper. Please don't type in anything about a real child." : "You changed seats. In real life you could never open another family's page.",
    },
  };
};
