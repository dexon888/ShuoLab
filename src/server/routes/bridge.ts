import { Hono } from "hono";
import { analyseRequestSchema, inputLogRequestSchema, mineRequestSchema } from "../../shared/bridge";
import type { AppBindings } from "../auth/access";
import { analyseText, deleteInput, inputLog, listMined, logInput, mineSentence } from "../services/bridge";
import { readJsonBody } from "../validation/body";
import { ApiError } from "../validation/errors";

/** The bridge to real Mandarin (FR-042). Pasted text is analysed and not kept. */
export const bridgeRoutes = new Hono<AppBindings>()
  .post("/analyse", async (c) => {
    const parsed = analyseRequestSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) throw new ApiError("BAD_REQUEST", "Paste between 1 and 5,000 characters.");
    return c.json(await analyseText(c.env.DB, parsed.data.text));
  })
  .get("/mined", async (c) => c.json({ mined: await listMined(c.env.DB) }))
  .post("/mined", async (c) => {
    const parsed = mineRequestSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) throw new ApiError("BAD_REQUEST", "Send the word and the sentence it was met in.");
    return c.json(await mineSentence(c.env.DB, parsed.data), 201);
  })
  .get("/input", async (c) => c.json(await inputLog(c.env.DB)))
  .post("/input", async (c) => {
    const parsed = inputLogRequestSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) throw new ApiError("BAD_REQUEST", "Send listening or reading, the minutes (1 to 600) and where it was from.");
    return c.json({ entry: await logInput(c.env.DB, parsed.data) }, 201);
  })
  .delete("/input/:id", async (c) => {
    await deleteInput(c.env.DB, c.req.param("id"));
    return c.json({ deleted: true });
  });
