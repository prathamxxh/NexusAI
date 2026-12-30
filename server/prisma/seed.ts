import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const db = new PrismaClient();
const org = await db.organization.upsert({ where: { slug: "demo" }, update: {}, create: { slug: "demo" } });
const password = await bcrypt.hash("demo12345", 12);
for (const role of ["CUSTOMER", "AGENT", "ADMIN"] as const) {
  const email = `${role.toLowerCase()}@demo.test`;
  await db.user.upsert({ where: { email }, update: {}, create: { email, name: `Demo ${role.toLowerCase()}`, password, role, orgId: org.id } });
}
if (!(await db.article.count({ where: { orgId: org.id } })))
  await db.article.create({ data: { orgId: org.id, title: "Password reset", body: "Use the Forgot password link. The email arrives within 10 minutes." } });
await db.$disconnect();
