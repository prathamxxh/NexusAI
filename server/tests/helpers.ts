
import request from "supertest";
import bcrypt from "bcryptjs";
import { Role } from "@prisma/client";
import { createApp } from "../src/app";
import { db } from "../src/db";
import { processNextDocument } from "../src/services/ingestion";

export { db };
export const app = createApp({ rateLimitMax: 10_000 });
export const PASSWORD = "password123";

export async function resetDb() {
  await db.$executeRawUnsafe(
    'TRUNCATE "Organization","User","Session","PasswordResetToken","Ticket","Message","Attachment","Article","Tag","TicketTag","TicketActivity","KnowledgeDocument","KnowledgeChunk" CASCADE'
  );
}

export async function makeUser(
  slug: string,
  name: string,
  role: Role = "CUSTOMER"
) {
  const org = await db.organization.upsert({
    where: { slug },
    update: {},
    create: { slug },
  });

  return db.user.create({
    data: {
      name,
      email: `${name}@${slug}.test`,
      role,
      orgId: org.id,
      password: await bcrypt.hash(PASSWORD, 4),
    },
  });
}

/** A logged-in browser: keeps the cookie and sends the CSRF token on writes. */
export async function login(email: string, password = PASSWORD) {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/login").send({ email, password });

  if (res.status !== 200) {
    throw new Error(`Login failed for ${email}: ${res.status}`);
  }

  let csrf: string = res.body.data.csrfToken;

  const write = (
    method: "post" | "patch" | "delete",
    url: string
  ) => agent[method](url).set("x-csrf-token", csrf);

  return {
    agent,
    id: res.body.data.id as string,
    get csrf() {
      return csrf;
    },
    set csrf(v: string) {
      csrf = v;
    },
    get: (url: string) => agent.get(url),
    post: (url: string) => write("post", url),
    patch: (url: string) => write("patch", url),
    delete: (url: string) => write("delete", url),
  };
}

/** One organisation with every role. */
export async function makeWorkspace(slug: string) {
  const users = {
    customer: await makeUser(slug, "customer"),
    other: await makeUser(slug, "other"),
    agent: await makeUser(slug, "agent", "AGENT"),
    admin: await makeUser(slug, "admin", "ADMIN"),
  };

  return {
    users,
    customer: await login(users.customer.email),
    other: await login(users.other.email),
    agent: await login(users.agent.email),
    admin: await login(users.admin.email),
  };
}

export type Workspace = Awaited<ReturnType<typeof makeWorkspace>>;

export async function makeTicket(
  client: Workspace["customer"],
  subject = "Cannot sign in"
) {
  const res = await client
    .post("/api/tickets")
    .send({ subject, body: "Please help", category: "ACCOUNT" });

  if (res.status !== 201) {
    throw new Error(`Ticket creation failed: ${res.status}`);
  }

  return res.body.data as { id: string };
}

/** Deterministic stand-in for an embedding model. */
export function wordVector(text: string) {
  const v = Array<number>(1536).fill(0);

  const stop = new Set(
    "the a an and or to of in on for is are be it i my your you we how do can with from this that please help what".split(" ")
  );

  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    if (stop.has(word)) continue;

    let h = 2166136261;

    for (const ch of word) {
      h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    }

    v[(h >>> 0) % 1536] += 1;
  }

  if (!v.some(Boolean)) v[0] = 1;

  return v;
}

export const embeddings = (input: string[]) =>
  Response.json({
    data: input.map((t, index) => ({
      index,
      embedding: wordVector(t),
    })),
  });

export function fakeOpenAI(
  chat: () => Response | Promise<Response> = () =>
    Response.json({
      choices: [{ message: { content: "AI reply [1]" } }],
    })
) {
  return async (url: unknown, init?: RequestInit) => {
    const endpoint = String(url);

    if (endpoint.endsWith("/embeddings")) {
      return embeddings(JSON.parse(String(init?.body)).input);
    }

    return chat();
  };
}

export function fakeGemini(
  chat: () => Response | Promise<Response> = () =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [{ text: "AI reply [1]" }],
          },
        },
      ],
    })
) {
  return async (url: unknown, init?: RequestInit) => {
    const endpoint = String(url);

    if (endpoint.includes(":generateContent")) {
      return chat();
    }

    if (endpoint.includes(":batchEmbedContents")) {
      const body = JSON.parse(String(init?.body));

      const vectors = body.requests.map((request: any) =>
        wordVector(
          request.content.parts.map((part: any) => part.text).join(" ")
        )
      );

      return Response.json({
        embeddings: vectors.map((values: number[]) => ({ values })),
      });
    }

    return new Response("Unexpected API endpoint", { status: 500 });
  };
}

/** Runs the background worker until the queue has nothing due. */
export async function drainQueue() {
  while (await processNextDocument()) {
    /* next */
  }
}
