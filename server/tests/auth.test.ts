import express from "express";
import { ObjectId } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserDoc } from "../src/types/db.js";

const inMemoryUsers: UserDoc[] = [];

function matchesFilter(doc: UserDoc, filter: Record<string, unknown>): boolean {
  for (const [key, val] of Object.entries(filter)) {
    if (key === "$or" && Array.isArray(val)) {
      if (!val.some((sub) => matchesFilter(doc, sub as Record<string, unknown>))) {
        return false;
      }
      continue;
    }

    const docVal = doc[key as keyof UserDoc];
    if (
      val &&
      typeof val === "object" &&
      !(val instanceof ObjectId) &&
      "$gt" in val
    ) {
      const gtVal = (val as { $gt: Date }).$gt;
      if (!(docVal instanceof Date) || docVal.getTime() <= gtVal.getTime()) {
        return false;
      }
      continue;
    }

    if (val instanceof ObjectId && docVal instanceof ObjectId) {
      if (!val.equals(docVal)) return false;
      continue;
    }

    if (docVal !== val) return false;
  }
  return true;
}

const mockUsersCollection = {
  async findOne(filter: Record<string, unknown>) {
    return inMemoryUsers.find((u) => matchesFilter(u, filter)) ?? null;
  },
  async insertOne(doc: UserDoc) {
    const _id = new ObjectId();
    inMemoryUsers.push({ ...doc, _id });
    return { insertedId: _id };
  },
  async updateOne(
    filter: Record<string, unknown>,
    update: { $set?: Partial<UserDoc> }
  ) {
    const idx = inMemoryUsers.findIndex((u) => matchesFilter(u, filter));
    if (idx === -1) return { matchedCount: 0, modifiedCount: 0 };
    if (update.$set) {
      inMemoryUsers[idx] = { ...inMemoryUsers[idx]!, ...update.$set };
    }
    return { matchedCount: 1, modifiedCount: 1 };
  },
};

vi.mock("../src/db/mongo.js", () => ({
  getDb: () => ({
    collection: (name: string) => {
      if (name === "users") return mockUsersCollection;
      return {};
    },
  }),
  getDatabaseStatus: async () => "not_configured",
  connectDatabase: async () => ({}),
  closeDatabase: async () => {},
}));

import { createApp } from "../src/app.js";
import { requireAdmin, requireAuth } from "../src/middlewares/auth.js";
import { errorHandler } from "../src/middlewares/errorHandler.js";
import { createRateLimiter } from "../src/middlewares/rateLimit.js";
import { clearSentDevEmails, getSentDevEmails } from "../src/services/mailer.js";
import { signAccessToken } from "../src/utils/jwt.js";

describe("Authentication system (/api/auth)", () => {
  const app = createApp();

  beforeEach(() => {
    inMemoryUsers.length = 0;
    clearSentDevEmails();
  });

  function extractTokenFromLastEmail(queryKey: string): string {
    const emails = getSentDevEmails();
    const last = emails[emails.length - 1];
    expect(last).toBeDefined();
    const match = last!.text.match(new RegExp(`${queryKey}=([^\\s]+)`));
    expect(match?.[1]).toBeTruthy();
    return decodeURIComponent(match![1]!);
  }

  it("registers, verifies email, logs in with httpOnly cookies, accesses /me, updates profile, refreshes & logs out", async () => {
    const agent = request.agent(app);

    // 1. Register
    const regRes = await agent.post("/api/auth/register").send({
      name: "Amina Rahman",
      email: "amina@example.com",
      phone: "+8801711111111",
      password: "Password123",
    });
    expect(regRes.status, JSON.stringify(regRes.body)).toBe(201);
    expect(regRes.body.success).toBe(true);
    expect(regRes.body.data.user.email).toBe("amina@example.com");
    expect(regRes.body.data.user.emailVerified).toBe(false);
    expect(regRes.body.data.user.passwordHash).toBeUndefined();

    // 2. Login blocked before verification
    const blockedLogin = await agent.post("/api/auth/login").send({
      email: "amina@example.com",
      password: "Password123",
    });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.error.code).toBe("EMAIL_NOT_VERIFIED");

    // 3. Resend verification and verify email
    const resendRes = await agent
      .post("/api/auth/resend-verification")
      .send({ email: "amina@example.com" });
    expect(resendRes.status).toBe(200);

    const verifyToken = extractTokenFromLastEmail("token");
    const verifyRes = await agent
      .post("/api/auth/verify-email")
      .send({ token: verifyToken });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verified).toBe(true);

    // 4. Login succeeds & sets httpOnly cookies
    const loginRes = await agent.post("/api/auth/login").send({
      email: "amina@example.com",
      password: "Password123",
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.emailVerified).toBe(true);
    const cookies = loginRes.headers["set-cookie"] as unknown as string[];
    expect(cookies.some((c) => c.startsWith("re_access_token="))).toBe(true);
    expect(cookies.some((c) => c.startsWith("re_refresh_token="))).toBe(true);

    // 5. Access /me and update profile
    const meRes = await agent.get("/api/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.name).toBe("Amina Rahman");

    const patchRes = await agent
      .patch("/api/auth/me")
      .send({ name: "Amina R.", phone: "+8801822222222" });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.user.name).toBe("Amina R.");
    expect(patchRes.body.data.user.phone).toBe("+8801822222222");

    // 6. Refresh token rotation
    const refreshRes = await agent.post("/api/auth/refresh");
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.user.email).toBe("amina@example.com");

    // 7. Logout clears session
    const logoutRes = await agent.post("/api/auth/logout");
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get("/api/auth/me");
    expect(meAfterLogout.status).toBe(401);
  });

  it("supports forgot-password and reset-password flow", async () => {
    await request(app).post("/api/auth/register").send({
      name: "Karim",
      email: "karim@example.com",
      password: "OldPassword1",
    });

    const forgotRes = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "karim@example.com" });
    expect(forgotRes.status, JSON.stringify(forgotRes.body)).toBe(200);

    const resetToken = extractTokenFromLastEmail("token");
    const resetRes = await request(app).post("/api/auth/reset-password").send({
      token: resetToken,
      newPassword: "NewPassword2",
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.reset).toBe(true);

    // Old password fails, new password succeeds
    const oldLogin = await request(app).post("/api/auth/login").send({
      email: "karim@example.com",
      password: "OldPassword1",
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post("/api/auth/login").send({
      email: "karim@example.com",
      password: "NewPassword2",
    });
    expect(newLogin.status).toBe(200);
  });

  it("enforces requireAuth and requireAdmin RBAC", async () => {
    const rbacApp = express();
    rbacApp.use(express.json());
    rbacApp.get("/protected", requireAuth, (_req, res) => {
      res.json({ ok: true });
    });
    rbacApp.get("/admin-only", requireAuth, requireAdmin, (_req, res) => {
      res.json({ ok: true });
    });
    rbacApp.use(errorHandler);

    const noAuth = await request(rbacApp).get("/protected");
    expect(noAuth.status).toBe(401);

    const userToken = signAccessToken({
      userId: new ObjectId().toHexString(),
      email: "user@example.com",
      role: "USER",
    });
    const adminToken = signAccessToken({
      userId: new ObjectId().toHexString(),
      email: "admin@example.com",
      role: "ADMIN",
    });

    const userOnAdmin = await request(rbacApp)
      .get("/admin-only")
      .set("Authorization", `Bearer ${userToken}`);
    expect(userOnAdmin.status).toBe(403);
    expect(userOnAdmin.body.error.code).toBe("FORBIDDEN");

    const adminOnAdmin = await request(rbacApp)
      .get("/admin-only")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminOnAdmin.status).toBe(200);
    expect(adminOnAdmin.body.ok).toBe(true);
  });

  it("rate limits excessive attempts when enabled", async () => {
    const limiterApp = express();
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxRequests: 2,
      keyPrefix: "test-limit",
      skipInTest: false,
    });
    limiterApp.get("/limited", limiter, (_req, res) => res.json({ ok: true }));
    limiterApp.use(
      (
        err: { statusCode?: number; code?: string },
        _req: express.Request,
        res: express.Response,
        _next: express.NextFunction
      ) => {
        res.status(err.statusCode ?? 500).json({ code: err.code });
      }
    );

    expect((await request(limiterApp).get("/limited")).status).toBe(200);
    expect((await request(limiterApp).get("/limited")).status).toBe(200);
    const blocked = await request(limiterApp).get("/limited");
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe("RATE_LIMIT_EXCEEDED");
  });
});
