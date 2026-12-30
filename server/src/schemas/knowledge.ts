import { z } from "zod";
export const articleInput = z.object({ title: z.string().trim().min(3).max(180), body: z.string().trim().min(20).max(100000) });
export const articleUpdate = articleInput.partial().refine(v => Object.keys(v).length > 0, "Provide at least one field");
export const documentTitle = z.object({ title: z.string().trim().min(1).max(180).optional() });
