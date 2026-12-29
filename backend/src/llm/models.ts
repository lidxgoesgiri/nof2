/** What the agents of these pages ask for. A site answers with it, or with the model that LLM_MODEL names. */
export const ASKED_FOR = "alibaba/qwen3.8-flash";

/** What the server adds to a call for a model it knows. One that thinks aloud first would use up the length of an answer. */
export const MODELS: Record<string, object> = { [ASKED_FOR]: {}, "@cf/google/gemma-4-26b-a4b-it": { chat_template_kwargs: { enable_thinking: false } } };
