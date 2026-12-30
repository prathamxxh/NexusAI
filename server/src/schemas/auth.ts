import { z } from "zod";
import { email, text } from "./common";
export const register = z.object({ name: text, email, password: z.string().min(8).max(72), org: text });
export const login = z.object({ email, password: z.string().min(1).max(72) });
