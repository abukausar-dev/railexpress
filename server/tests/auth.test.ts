import { toNodeHandler } from "better-auth/node";
import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createAuth, type RailExpressAuth } from "../src/auth/betterAuth.js";
import { DEMO_USERS, seedDemoUsers } from "../src/db/seedUsers.js";
import {
  requireAdmin,
  requireAuth,
  requireVerifiedEmail,
  type AuthenticatedRequest,
} from "../src/middlewares/auth.js";
import { errorHandler } from "../src/middlewares/errorHandler.js";
import { createRateLimiter } from "../src/middlewares/rateLimit.js";
import { clearSentDevEmails, getSentDevEmails } from "../src/services/mailer.js";

function createInMemoryAuth(): { auth: RailExpressAuth; db: MemoryDB } {
  const db: MemoryDB = {
    user: [],
    session: [],
    account: [],
    verification: [],
    jwks: [],
  };
  const auth = createAuth(memoryAdapter(db));
  return { auth, db };
}

function extractTokenFromLastEmail(queryKey: string): string {
  const emails = getSentDevEmails();
  const last = emails[emails.length - 1];
  expect(last).toBeDefined();
  const match = last!.text.match(new RegExp(`${queryKey}=([^\\s]+)`));
  expect(match?.[1]).toBeTruthy();
  return decodeURIComponent(match![1]!);
}

describe("Better Auth + JWT hybrid authentication (/api/auth)", () => {
  let memDb: MemoryDB;
  let auth: RailExpressAuth;
  let app: express.Express;

  beforeEach(() => {
    clearSentDevEmails();
    const created = createInMemoryAuth();
    memDb = created.db;
    auth = created.auth;
    app = createApp({ auth });
  });

  it("enforces verification, ignores signup role injection, issues httpOnly cookies & Bearer JWTs, and updates profile", async () => {
    const agent = request.agent(app);

    // 1. Register (attempting role: ADMIN must be ignored by input: false)
    const signUpRes = await agent.post("/api/auth/sign-up/email").send({
      name: "Amina Rahman",
      email: "amina@example.com",
      phone: "+8801711111111",
      password: "Password123",
      role: "ADMIN",
    });
    expect(signUpRes.status).toBe(200);
    expect(signUpRes.body.user.email).toBe("amina@example.com");
    expect(signUpRes.body.user.emailVerified).toBe(false);
    expect(signUpRes.body.user.role).toBe("USER");

    // 2. Unverified login blocked
    const blockedLogin = await agent.post("/api/auth/sign-in/email").send({
      email: "amina@example.com",
      password: "Password123",
    });
    expect(blockedLogin.status).toBe(403);

    // 3. Verify email using token sent via mailer.ts
    const verifyToken = extractTokenFromLastEmail("token");
    const verifyRes = await agent.get(
      `/api/auth/verify-email?token=${encodeURIComponent(verifyToken)}`
    );
    expect(verifyRes.status).toBe(200);

    // 4. Sign in with verified email -> sets Better Auth cookie session
    const signInRes = await agent.post("/api/auth/sign-in/email").send({
      email: "amina@example.com",
      password: "Password123",
    });
    expect(signInRes.status).toBe(200);
    expect(signInRes.body.user.emailVerified).toBe(true);
    const setCookies = signInRes.headers["set-cookie"] as unknown as string[];
    expect(setCookies.some((c) => c.includes("better-auth.session_token"))).toBe(true);

    // 5. Cookie session accesses /api/profile and updates name/phone
    const profileGet = await agent.get("/api/profile");
    expect(profileGet.status).toBe(200);
    expect(profileGet.body.data.user.role).toBe("USER");

    const profilePatch = await agent
      .patch("/api/profile")
      .send({ name: "Amina R.", phone: "+8801822222222" });
    expect(profilePatch.status).toBe(200);
    expect(profilePatch.body.data.user.name).toBe("Amina R.");
    expect(profilePatch.body.data.user.phone).toBe("+8801822222222");

    // 6. JWT plugin issues stateless Bearer token & JWKS
    const tokenRes = await agent.get("/api/auth/token");
    expect(tokenRes.status).toBe(200);
    const jwtToken = tokenRes.body.token as string;
    expect(typeof jwtToken).toBe("string");

    const jwksRes = await request(app).get("/api/auth/jwks");
    expect(jwksRes.status).toBe(200);
    expect(Array.isArray(jwksRes.body.keys)).toBe(true);
    expect(jwksRes.body.keys.length).toBeGreaterThan(0);

    // 7. Stateless client (no cookies) authenticates via Authorization: Bearer <jwt>
    const bearerRes = await request(app)
      .get("/api/profile")
      .set("Authorization", `Bearer ${jwtToken}`);
    expect(bearerRes.status).toBe(200);
    expect(bearerRes.body.data.user.email).toBe("amina@example.com");

    const invalidBearer = await request(app)
      .get("/api/profile")
      .set("Authorization", "Bearer invalid.jwt.token");
    expect(invalidBearer.status).toBe(401);

    // 8. Sign out invalidates cookie session
    const signOutRes = await agent.post("/api/auth/sign-out").send({});
    expect(signOutRes.status).toBe(200);

    const afterSignOut = await agent.get("/api/profile");
    expect(afterSignOut.status).toBe(401);
  });

  it("supports forgot-password and reset-password flow", async () => {
    await request(app).post("/api/auth/sign-up/email").send({
      name: "Karim",
      email: "karim@example.com",
      password: "OldPassword1",
    });

    const verifyToken = extractTokenFromLastEmail("token");
    await request(app).get(
      `/api/auth/verify-email?token=${encodeURIComponent(verifyToken)}`
    );

    const forgotRes = await request(app)
      .post("/api/auth/request-password-reset")
      .send({ email: "karim@example.com" });
    expect(forgotRes.status).toBe(200);

    const resetToken = extractTokenFromLastEmail("token");
    const resetRes = await request(app).post("/api/auth/reset-password").send({
      token: resetToken,
      newPassword: "NewPassword2",
    });
    expect(resetRes.status).toBe(200);

    const oldLogin = await request(app).post("/api/auth/sign-in/email").send({
      email: "karim@example.com",
      password: "OldPassword1",
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app).post("/api/auth/sign-in/email").send({
      email: "karim@example.com",
      password: "NewPassword2",
    });
    expect(newLogin.status).toBe(200);
  });

  it("enforces requireAuth, requireVerifiedEmail, and requireAdmin RBAC", async () => {
    const rbacApp = express();
    rbacApp.locals.auth = auth;
    rbacApp.all("/api/auth/*splat", (req, res, next) => {
      return toNodeHandler(auth)(req, res).catch(next);
    });
    rbacApp.use(express.json());
    rbacApp.get(
      "/test-verified",
      requireAuth,
      requireVerifiedEmail,
      (req: AuthenticatedRequest, res) => {
        res.json({ ok: true, userId: req.auth?.userId });
      }
    );
    rbacApp.get("/test-admin", requireAuth, requireAdmin, (_req, res) => {
      res.json({ ok: true });
    });
    rbacApp.use(errorHandler);

    // Unauthenticated -> 401
    expect((await request(rbacApp).get("/test-verified")).status).toBe(401);

    // Sign up & verify standard user
    const userAgent = request.agent(rbacApp);
    await userAgent.post("/api/auth/sign-up/email").send({
      name: "Normal User",
      email: "normal@example.com",
      password: "Password123",
    });
    const verifyToken = extractTokenFromLastEmail("token");
    await userAgent.get(
      `/api/auth/verify-email?token=${encodeURIComponent(verifyToken)}`
    );
    await userAgent.post("/api/auth/sign-in/email").send({
      email: "normal@example.com",
      password: "Password123",
    });

    // Unverified flag in session -> 403 EMAIL_NOT_VERIFIED
    const userRows = memDb.user as Array<{
      email: string;
      role: string;
      emailVerified: boolean;
    }>;
    const row = userRows.find((u) => u.email === "normal@example.com");
    expect(row).toBeDefined();
    row!.emailVerified = false;

    const unverifiedRes = await userAgent.get("/test-verified");
    expect(unverifiedRes.status).toBe(403);
    expect(unverifiedRes.body.error.code).toBe("EMAIL_NOT_VERIFIED");

    // Verified USER succeeds on /test-verified, gets 403 on /test-admin
    row!.emailVerified = true;
    expect((await userAgent.get("/test-verified")).status).toBe(200);
    const nonAdminRes = await userAgent.get("/test-admin");
    expect(nonAdminRes.status).toBe(403);
    expect(nonAdminRes.body.error.code).toBe("FORBIDDEN");

    // Promote user in memory DB to ADMIN and mint new Bearer JWT
    row!.role = "ADMIN";

    const adminTokenRes = await userAgent.get("/api/auth/token");
    expect(adminTokenRes.status).toBe(200);
    const adminJwt = adminTokenRes.body.token as string;

    const adminRes = await request(rbacApp)
      .get("/test-admin")
      .set("Authorization", `Bearer ${adminJwt}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.ok).toBe(true);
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
    limiterApp.use(errorHandler);

    expect((await request(limiterApp).get("/limited")).status).toBe(200);
    expect((await request(limiterApp).get("/limited")).status).toBe(200);
    const blocked = await request(limiterApp).get("/limited");
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
  });

  it("seeds idempotent demo users into Better Auth schema and signs in with expected RBAC", async () => {
    const firstRunCount = await seedDemoUsers(auth);
    const secondRunCount = await seedDemoUsers(auth);

    expect(firstRunCount).toBe(DEMO_USERS.length);
    expect(secondRunCount).toBe(0);

    const seedApp = express();
    seedApp.locals.auth = auth;
    seedApp.all("/api/auth/*splat", (req, res, next) => {
      return toNodeHandler(auth)(req, res).catch(next);
    });
    seedApp.use(express.json());
    seedApp.get(
      "/test-admin",
      requireAuth,
      requireAdmin,
      (req: AuthenticatedRequest, res) => {
        res.json({ role: req.auth?.role });
      }
    );
    seedApp.use(errorHandler);

    const admin = DEMO_USERS.find((u) => u.role === "ADMIN");
    const passenger = DEMO_USERS.find((u) => u.role === "USER");
    expect(admin).toBeDefined();
    expect(passenger).toBeDefined();

    const adminAgent = request.agent(seedApp);
    const adminSignIn = await adminAgent.post("/api/auth/sign-in/email").send({
      email: admin!.email,
      password: admin!.password,
    });
    expect(adminSignIn.status).toBe(200);
    expect(adminSignIn.body.user.role).toBe("ADMIN");

    const adminCheck = await adminAgent.get("/test-admin");
    expect(adminCheck.status).toBe(200);
    expect(adminCheck.body.role).toBe("ADMIN");

    const passengerAgent = request.agent(seedApp);
    const passengerSignIn = await passengerAgent
      .post("/api/auth/sign-in/email")
      .send({
        email: passenger!.email,
        password: passenger!.password,
      });
    expect(passengerSignIn.status).toBe(200);
    expect(passengerSignIn.body.user.role).toBe("USER");

    const passengerAdminCheck = await passengerAgent.get("/test-admin");
    expect(passengerAdminCheck.status).toBe(403);
    expect(passengerAdminCheck.body.error.code).toBe("FORBIDDEN");
  });
});
