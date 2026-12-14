import { z } from "zod";
import { MAX_SEATS_PER_BOOKING, type SeatClass } from "./api.js";

export const CreateHoldBodySchema = z
  .object({
    tripId: z.string().trim().min(1, "tripId is required"),
    fromStopIndex: z.number().int().min(0, "fromStopIndex must be >= 0"),
    toStopIndex: z.number().int().min(1, "toStopIndex must be >= 1"),
    seatIds: z
      .array(z.string().trim().min(1))
      .min(1, "Select at least 1 seat")
      .max(
        MAX_SEATS_PER_BOOKING,
        `At most ${MAX_SEATS_PER_BOOKING} seats may be held at once`
      ),
  })
  .refine((val) => val.fromStopIndex < val.toStopIndex, {
    message: "fromStopIndex must be less than toStopIndex",
    path: ["toStopIndex"],
  })
  .refine((val) => new Set(val.seatIds).size === val.seatIds.length, {
    message: "Duplicate seatIds are not allowed",
    path: ["seatIds"],
  });

export type CreateHoldInput = z.infer<typeof CreateHoldBodySchema>;

export interface HoldDto {
  holdId: string;
  tripId: string;
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  fromStopIndex: number;
  toStopIndex: number;
  fromStationCode: string;
  fromStationName: string;
  toStationCode: string;
  toStationName: string;
  boardingDepartureAt: string;
  alightingArrivalAt: string;
  seatIds: string[];
  seatClass: SeatClass;
  unitFareBDT: number;
  totalAmountBDT: number;
  expiresAt: string;
}

export const PaymentMethodHintSchema = z.enum([
  "SIMULATED_BKASH",
  "SIMULATED_NAGAD",
  "SIMULATED_CARD",
]);

export type PaymentMethodHint = z.infer<typeof PaymentMethodHintSchema>;

export const SimulatedOutcomeSchema = z.enum(["SUCCESS", "FAILED", "TIMEOUT"]);

export type SimulatedOutcome = z.infer<typeof SimulatedOutcomeSchema>;
