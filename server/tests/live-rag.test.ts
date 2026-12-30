import { afterAll, describe, expect, it } from "vitest";
import { db, drainQueue, makeWorkspace, resetDb } from "./helpers";
import { minScore, retrieve } from "../src/services/knowledge";

// Calls OpenAI and costs a little:  RUN_LIVE_AI=1 OPENAI_API_KEY=sk-... npm test -- live-rag
// Questions are worded unlike the articles. Use the printed scores to choose RAG_MIN_SCORE.
describe.skipIf(!process.env.RUN_LIVE_AI)("live semantic retrieval", () => {
  afterAll(() => db.$disconnect());
  it("finds paraphrased questions and ignores unrelated ones", async () => {
    await resetDb();
    const w = await makeWorkspace("acme");
    for (const [title, body] of [
      ["Refund policy", "A refund is paid to the original card within five business days."],
      ["VPN troubleshooting", "If the VPN disconnects, restart the VPN client and reconnect."],
      ["Password reset", "Reset a forgotten password with the link on the sign in page."],
    ]) await w.agent.post("/api/knowledge").send({ title, body }).expect(201);
    await drainQueue();
    const cases: [string, string | null][] = [
      ["When will I get my money back?", "Refund policy"],
      ["My remote connection to the office keeps dropping", "VPN troubleshooting"],
      ["I am locked out because I can't remember my login details", "Password reset"],
      ["What is a good chocolate cake recipe?", null],
      ["Who won the football yesterday?", null],
    ];
    for (const [question, expected] of cases) {
      const found = await retrieve(w.users.agent, question);
      console.log(`${question} -> ${found.map(f => `${f.source.title} ${f.score.toFixed(3)}`).join(", ") || "(nothing)"} [threshold ${minScore()}]`);
      expect.soft(found[0]?.source.title ?? null, question).toBe(expected);
    }
  });
});
