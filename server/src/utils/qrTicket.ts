import { SignJWT, jwtVerify } from "jose";
import { getEnv } from "../config/env.js";
import { AppError } from "../middlewares/errorHandler.js";

const QR_ISSUER = "railexpress";
const QR_AUDIENCE = "railexpress-pnr-verify";

export interface QrTicketPayload {
  pnr: string;
  tripId: string;
  trainNumber: string;
  fromStationCode: string;
  toStationCode: string;
  boardingDepartureAt: string;
  seatIds: string[];
  totalAmountBDT: number;
}

function getQrKey(): Uint8Array {
  return new TextEncoder().encode(getEnv().JWT_SECRET);
}

export async function signQrTicketToken(
  payload: QrTicketPayload
): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.pnr)
    .setIssuer(QR_ISSUER)
    .setAudience(QR_AUDIENCE)
    .setIssuedAt()
    .sign(getQrKey());
}

export async function verifyQrTicketToken(
  token: string
): Promise<QrTicketPayload> {
  try {
    const { payload } = await jwtVerify(token, getQrKey(), {
      issuer: QR_ISSUER,
      audience: QR_AUDIENCE,
    });

    if (
      typeof payload.pnr !== "string" ||
      typeof payload.tripId !== "string" ||
      typeof payload.trainNumber !== "string" ||
      typeof payload.fromStationCode !== "string" ||
      typeof payload.toStationCode !== "string" ||
      typeof payload.boardingDepartureAt !== "string" ||
      !Array.isArray(payload.seatIds) ||
      typeof payload.totalAmountBDT !== "number"
    ) {
      throw new Error("Malformed QR ticket payload");
    }

    return {
      pnr: payload.pnr,
      tripId: payload.tripId,
      trainNumber: payload.trainNumber,
      fromStationCode: payload.fromStationCode,
      toStationCode: payload.toStationCode,
      boardingDepartureAt: payload.boardingDepartureAt,
      seatIds: payload.seatIds.map(String),
      totalAmountBDT: payload.totalAmountBDT,
    };
  } catch {
    throw new AppError(
      400,
      "INVALID_QR_TOKEN",
      "Invalid or tampered QR ticket token."
    );
  }
}
