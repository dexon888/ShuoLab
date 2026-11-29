import { Hono } from "hono";
import { fluencyAttemptRequestSchema } from "../../shared/fluency";
import type { AppBindings } from "../auth/access";
import { fluencySummary, recordFluency } from "../services/fluency";
import { readJsonBody } from "../validation/body";
import { ApiError } from "../validation/errors";

/** Speaking fluency tasks (FR-040). Transcripts and word timings only; never audio. */
export const fluencyRoutes = new Hono<AppBindings>()
  .get("/", async (c) => c.json(await fluencySummary(c.env.DB)))
  .post("/attempts", async (c) => {
    const parsed = fluencyAttemptRequestSchema.safeParse(await readJsonBody(c.req.raw));
    if (!parsed.success) throw new ApiError("BAD_REQUEST", "Send the task, the transcript and the word timings.");
    return c.json({ attempt: await recordFluency(c.env.DB, parsed.data) }, 201);
  });
