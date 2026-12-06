import type { RailExpressAuth } from "../auth/betterAuth.js";
import type { UserRole } from "../types/db.js";

interface DemoUserSeed {
  name: string;
  email: string;
  phone: string;
  password: string;
  role: UserRole;
}

export const DEMO_USERS: readonly DemoUserSeed[] = [
  {
    name: "RailExpress Admin",
    email: "admin@railexpress.bd",
    phone: "+8801700000001",
    password: process.env.SEED_ADMIN_PASSWORD ?? "Admin@12345",
    role: "ADMIN",
  },
  {
    name: "Demo Passenger",
    email: "passenger@railexpress.bd",
    phone: "+8801700000002",
    password: process.env.SEED_PASSENGER_PASSWORD ?? "Passenger@12345",
    role: "USER",
  },
];

export async function seedDemoUsers(auth: RailExpressAuth): Promise<number> {
  const ctx = await auth.$context;
  let createdCount = 0;

  for (const demo of DEMO_USERS) {
    const normalizedEmail = demo.email.toLowerCase();
    const existing = await ctx.internalAdapter.findUserByEmail(normalizedEmail, {
      includeAccounts: true,
    });

    if (!existing) {
      const created = await ctx.internalAdapter.createUser(
        {
          name: demo.name,
          email: normalizedEmail,
          phone: demo.phone,
          emailVerified: true,
          role: demo.role,
        },
        { method: "admin" }
      );

      const passwordHash = await ctx.password.hash(demo.password);
      await ctx.internalAdapter.linkAccount({
        userId: created.id,
        accountId: created.id,
        providerId: "credential",
        password: passwordHash,
      });

      createdCount += 1;
      continue;
    }

    await ctx.internalAdapter.updateUser(existing.user.id, {
      name: demo.name,
      phone: demo.phone,
      emailVerified: true,
      role: demo.role,
    });

    const hasCredentialAccount = existing.accounts.some(
      (acc) => acc.providerId === "credential"
    );
    if (!hasCredentialAccount) {
      const passwordHash = await ctx.password.hash(demo.password);
      await ctx.internalAdapter.linkAccount({
        userId: existing.user.id,
        accountId: existing.user.id,
        providerId: "credential",
        password: passwordHash,
      });
    }
  }

  return createdCount;
}
