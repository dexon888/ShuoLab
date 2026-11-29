import { Hono } from "hono";
import { z } from "zod";
import { drillAnswersSchema } from "../../shared/characters";
import type { AppBindings } from "../auth/access";
import { characterInfo, homophoneDrill, listCharacters, recordDrill } from "../services/characters";
import { readJsonBody } from "../validation/body";
import { ApiError } from "../validation/errors";

const listQuery = z.object({ offset: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(200).default(100) });
const ONE_HAN = /^\p{Script=Han}$/u;

/** The character system (FR-041). */
export const characterRoutes = new Hono<AppBindings>()
  .get("/", async (c) => {
    const q = listQuery.safeParse(c.req.query());
    if (!q.success) throw new ApiError("BAD_REQUEST", "offset and limit must be whole numbers; limit at most 200.");
    return c.json(await listCharacters(c.env.DB, q.data.offset, q.data.limit));
  })
  .get("/drill", async (c) => c.json({ questions: await homophoneDrill(c.env.DB) }))
  .post("/drill", async (c) => {
    const parsed = drillAnswersSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) throw new ApiError("BAD_REQUEST", "Send the answers: word, answer and what was chosen.");
    return c.json(await recordDrill(c.env.DB, parsed.data.answers), 201);
  })
  .get("/:char", async (c) => {
    const char = c.req.param("char");
    if (!ONE_HAN.test(char)) throw new ApiError("BAD_REQUEST", "Ask about one Chinese character.");
    return c.json(await characterInfo(c.env.DB, char));
  });
