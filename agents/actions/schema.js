/** An action that takes nothing. */
export const NOTHING = { type: "object", properties: {}, additionalProperties: false };
/** @param {object} properties @param {string[]} [required] */
export const takes = (properties, required = Object.keys(properties)) => ({ type: "object", additionalProperties: false, required, properties });

/** @param {{ register: (action: object) => void }} actions @param {object[]} list @param {object} [reach] Who may use them, besides this page. */
export const register = (actions, list, reach = { availability: "local-only" }) => { for (const action of list) actions.register({ ...action, ...reach }); };
