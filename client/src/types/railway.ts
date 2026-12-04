import { z } from "zod";
import {
  APP_CURRENCY_SYMBOL,
  CANCELLATION_CUTOFF_HOURS,
  SeatClassSchema,
  type SeatClass,
} from "./api";

export interface StationOption {
  code: string;
  name: string;
  city: string;
  division: string;
}

export interface CorridorStop {
  stopIndex: number;
  code: string;
  name: string;
  timeOffsetLabel: string;
}

export interface FeaturedCorridor {
  id: string;
  trainNumber: string;
  trainName: string;
  fromCode: string;
  toCode: string;
  durationLabel: string;
  stops: CorridorStop[];
  startingFareBDT: number;
  classes: SeatClass[];
}

export interface SeatClassMeta {
  id: SeatClass;
  label: string;
  shortLabel: string;
  description: string;
  perKmRateBDT: number;
}

export const SEAT_CLASS_META: Record<SeatClass, SeatClassMeta> = {
  AC_BERTH: {
    id: "AC_BERTH",
    label: "AC Berth (Snigdha Sleeper)",
    shortLabel: "AC Berth",
    description: "Private air-conditioned sleeper cabin with reading lights and linen.",
    perKmRateBDT: 4.2,
  },
  AC_CHAIR: {
    id: "AC_CHAIR",
    label: "AC Chair (Snigdha)",
    shortLabel: "AC Chair",
    description: "Reclining air-conditioned executive seating with panoramic windows.",
    perKmRateBDT: 2.6,
  },
  FIRST_CHAIR: {
    id: "FIRST_CHAIR",
    label: "First Class Chair",
    shortLabel: "1st Chair",
    description: "Spacious cushioned seating with priority boarding and power outlets.",
    perKmRateBDT: 1.9,
  },
  SHOVAN_CHAIR: {
    id: "SHOVAN_CHAIR",
    label: "Shovan Chair",
    shortLabel: "Shovan",
    description: "Comfortable intercity commuter seating with high frequency availability.",
    perKmRateBDT: 1.25,
  },
};

export const TrainSearchQuerySchema = z
  .object({
    from: z.string().trim().min(2, "Select a departure station"),
    to: z.string().trim().min(2, "Select a destination station"),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a valid journey date"),
    seatClass: SeatClassSchema.optional(),
  })
  .refine((val) => val.from !== val.to, {
    message: "Origin and destination stations must be different",
    path: ["to"],
  });

export type TrainSearchQuery = z.infer<typeof TrainSearchQuerySchema>;

export function formatBDT(amount: number): string {
  const safe = Math.max(0, Math.round(amount));
  return `${APP_CURRENCY_SYMBOL}${safe.toLocaleString("en-US")}`;
}

export interface RefundCalculation {
  eligible: boolean;
  refundPercentage: number;
  refundAmountBDT: number;
  cancellationFeeBDT: number;
  reason: string;
}

/**
 * Mirrors server cancellation tiers:
 * >= 48h: 90% refund | 24h-<48h: 75% refund | 2h-<24h: 50% refund | <2h: ineligible
 */
export function calculateRefundTier(
  hoursBeforeDeparture: number,
  totalAmountBDT: number
): RefundCalculation {
  const safeTotal = Math.max(0, Math.round(totalAmountBDT));

  if (hoursBeforeDeparture < CANCELLATION_CUTOFF_HOURS) {
    return {
      eligible: false,
      refundPercentage: 0,
      refundAmountBDT: 0,
      cancellationFeeBDT: safeTotal,
      reason: `Self-service cancellation closes ${CANCELLATION_CUTOFF_HOURS} hours before departure.`,
    };
  }

  let refundPercentage = 50;
  if (hoursBeforeDeparture >= 48) {
    refundPercentage = 90;
  } else if (hoursBeforeDeparture >= 24) {
    refundPercentage = 75;
  }

  const refundAmountBDT = Math.round((safeTotal * refundPercentage) / 100);
  const cancellationFeeBDT = Math.max(0, safeTotal - refundAmountBDT);

  return {
    eligible: true,
    refundPercentage,
    refundAmountBDT,
    cancellationFeeBDT,
    reason: `${refundPercentage}% refundable (${100 - refundPercentage}% cancellation fee).`,
  };
}
