import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";

describe("Express API health & error handling", () => {
  const app = createApp();

  it("GET /api/health returns 200 with service and database status", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.ok).toBe(true);
    expect(res.body.data.service).toBe("railexpress-api");
    expect(["connected", "disconnected", "not_configured"]).toContain(
      res.body.data.database
    );
    expect(typeof res.body.data.timestamp).toBe("string");
  });

  it("returns structured 404 JSON for unknown routes", async () => {
    const res = await request(app).get("/api/unknown-route");
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "Route GET /api/unknown-route not found",
      },
    });
  });
});
