/** The runtime marks an answer from a model with this name as scripted, so nobody takes it for a real one. */
const NAME = "neuro-san-mock-n-of-2";
const SENTENCE = "This computer has no model key, so a script wrote this sentence.";

/** Answers in the OpenAI format from fixed rules, so the page can be tried without a key. */
export const scriptedModel = async (request: Request): Promise<Response> => {
  if (request.method !== "POST" || !new URL(request.url).pathname.endsWith("/chat/completions")) return new Response("not found", { status: 404 });
  const { stream } = await request.json() as { stream?: boolean };
  const message = { role: "assistant", content: SENTENCE };
  if (!stream) return Response.json({ model: NAME, choices: [{ index: 0, message, finish_reason: "stop" }] });
  const line = (choice: object) => `data: ${JSON.stringify({ model: NAME, choices: [{ index: 0, ...choice }] })}\n\n`;
  return new Response(`${line({ delta: message })}${line({ delta: {}, finish_reason: "stop" })}data: [DONE]\n\n`, { headers: { "Content-Type": "text/event-stream" } });
};
