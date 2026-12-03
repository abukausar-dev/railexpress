import type { NextFunction, Request, Response } from "express";
import { AppError } from "./errorHandler.js";

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  skipInTest?: boolean;
}

export function createRateLimiter(options: RateLimitOptions) {
  const hits = new Map<string, number[]>();

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (options.skipInTest && process.env.NODE_ENV === "test") {
      next();
      return;
    }

    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${options.keyPrefix}:${clientIp}`;

    const recent = (hits.get(key) ?? []).filter(
      (timestamp) => now - timestamp < options.windowMs
    );

    if (recent.length >= options.maxRequests) {
      throw new AppError(
        429,
        "RATE_LIMIT_EXCEEDED",
        "Too many requests. Please wait a moment and try again."
      );
    }

    recent.push(now);
    hits.set(key, recent);
    next();
  };
}
