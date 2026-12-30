import { z } from "zod";
export const text = z.string().trim().min(1).max(5000);
export const email = z.string().trim().toLowerCase().email();
export const status = z.enum(["OPEN", "PENDING", "CLOSED"]);
export const priority = z.enum(["LOW", "MEDIUM", "HIGH"]);
export const category = z.enum(["GENERAL", "BILLING", "TECHNICAL", "ACCOUNT"]);
export const id = z.object({ id: z.string().min(1).max(40) });
