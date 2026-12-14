import type { Db } from "mongodb";
import { getCollections } from "../db/collections.js";
import { ADVANCE_BOOKING_DAYS } from "../types/api.js";
import type { TrainCoachTemplate, TripSeat } from "../types/db.js";
import { getDhakaDateParts } from "../utils/segments.js";

export function buildTripDepartureDate(journeyDate: string, hhmm: string): Date {
  // Store Bangladesh Standard Time (UTC+06:00) consistently
  return new Date(`${journeyDate}T${hhmm}:00+06:00`);
}

export function buildTripSeats(coaches: TrainCoachTemplate[]): TripSeat[] {
  return coaches.flatMap((coach) =>
    coach.seats.map((seat) => ({
      seatId: seat.seatId,
      coachCode: coach.coachCode,
      seatClass: coach.seatClass,
      row: seat.row,
      col: seat.col,
      isWindow: seat.isWindow,
      blocked: false,
      reservations: [],
    }))
  );
}

/**
 * Ensures active trains have SCHEDULED trip documents across [today, today + daysAhead]
 * in Asia/Dhaka using non-destructive $setOnInsert upserts.
 */
export async function ensureUpcomingTripsForHorizon(
  db: Db,
  daysAhead: number = ADVANCE_BOOKING_DAYS,
  now: Date = new Date()
): Promise<number> {
  const cols = getCollections(db);
  const trainDocs = await cols.trains.find({ active: true }).toArray();
  if (trainDocs.length === 0) {
    return 0;
  }

  let tripsCreated = 0;

  for (let dayOffset = 0; dayOffset <= daysAhead; dayOffset += 1) {
    const targetDate = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);
    const { journeyDate, weekday } = getDhakaDateParts(targetDate);

    for (const train of trainDocs) {
      if (!train._id || !train.runningDays.includes(weekday)) continue;

      const result = await cols.trips.updateOne(
        { trainId: train._id, journeyDate },
        {
          $setOnInsert: {
            trainId: train._id,
            trainNumber: train.trainNumber,
            trainName: train.name,
            journeyDate,
            departureAt: buildTripDepartureDate(
              journeyDate,
              train.departureTimeHHMM
            ),
            status: "SCHEDULED",
            stops: train.stops,
            ratePerKm: train.ratePerKm,
            seats: buildTripSeats(train.coaches),
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true }
      );

      if (result.upsertedCount > 0) {
        tripsCreated += 1;
      }
    }
  }

  return tripsCreated;
}
