import { z } from "zod";
import { text } from "./common";
export const message = z.object({ body: text, internal: z.boolean().default(false) });
export const suggest = z.object({ ticketId: z.string().min(1).max(40) });
