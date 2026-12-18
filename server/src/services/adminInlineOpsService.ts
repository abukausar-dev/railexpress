import { ObjectId, type ClientSession, type Db, type MongoClient } from "mongodb";
import { getCollections } from "../db/collections.js";
import { AppError } from "../middlewares/errorHandler.js";
import type {
  AdminCancelBookingResponseDto,
  AdminUserDto,
} from "../types/admin.js";
import type { AuditLogDoc, BookingDoc, PaymentDoc, UserRole } from "../types/db.js";
import { parseObjectId } from "../utils/objectId.js";
import { formatBookingDto } from "./bookingService.js";
import type { PaymentGateway } from "./payment/PaymentGateway.js";
import { simulatedPaymentGateway } from "./payment/SimulatedPaymentGateway.js";
import { createSslCommerzGatewayFromEnv } from "./payment/SslCommerzGateway.js";
import { createStripeGatewayFromEnv } from "./payment/StripeGateway.js";

function resolveRefundGateway(
  paidPayment: PaymentDoc,
  override?: PaymentGateway
): PaymentGateway {
  if (override) return override;
  if (paidPayment.provider === "SSLCOMMERZ") {
    return createSslCommerzGatewayFromEnv() ?? simulatedPaymentGateway;
  }
  if (paidPayment.provider === "STRIPE") {
    return createStripeGatewayFromEnv() ?? simulatedPaymentGateway;
  }
  return simulatedPaymentGateway;
}

/**
 * Cancels an individual CONFIRMED booking as an ADMIN with 100% refund,
 * atomic release of BOOKED seat segments, payment refund update, and audit log.
 */
export async function cancelBookingByAdmin(
  db: Db,
  adminUserIdRaw: string,
  pnrRaw: string,
  options: {
    reason?: string;
    mongoClient?: MongoClient;
    gateway?: PaymentGateway;
    now?: Date;
  } = {}
): Promise<AdminCancelBookingResponseDto> {
  const now = options.now ?? new Date();
  const adminId = parseObjectId(adminUserIdRaw, "adminUserId");
  const pnr = pnrRaw.trim().toUpperCase();
  const cols = getCollections(db);

  const booking = await cols.bookings.findOne({ pnr });
  if (!booking || !booking._id) {
    throw new AppError(404, "NOT_FOUND", "Booking not found.");
  }

  if (booking.status !== "CONFIRMED") {
    throw new AppError(
      409,
      "ALREADY_CANCELLED",
      "This booking has already been cancelled."
    );
  }

  const refundAmountBDT = booking.totalAmountBDT;
  const paidPayment = await cols.payments.findOne({
    bookingId: booking._id,
    status: "PAID",
  });

  if (paidPayment && refundAmountBDT > 0) {
    const gateway = resolveRefundGateway(paidPayment, options.gateway);
    await gateway.refundPayment({
      providerTxnId: paidPayment.providerTxnId,
      ...(paidPayment.bankTranId ? { bankTranId: paidPayment.bankTranId } : {}),
      ...(paidPayment.stripePaymentIntentId
        ? { stripePaymentIntentId: paidPayment.stripePaymentIntentId }
        : {}),
      refundAmountBDT,
      reason: options.reason ?? `Admin PNR cancellation (${booking.pnr})`,
    });
  }

  const updatedBooking: BookingDoc = {
    ...booking,
    status: "CANCELLED_BY_ADMIN",
    refundAmountBDT: booking.refundAmountBDT + refundAmountBDT,
    cancelledAt: now,
    updatedAt: now,
  };

  const auditDoc: AuditLogDoc = {
    actorId: adminId,
    actorRole: "ADMIN",
    action: "ADMIN_BOOKING_CANCELLED",
    resourceType: "BOOKING",
    resourceId: booking.pnr,
    metadata: {
      refundAmountBDT,
      seatIds: booking.seatIds,
      ...(options.reason ? { reason: options.reason } : {}),
    },
    createdAt: now,
  };

  const applyCancel = async (session?: ClientSession) => {
    const opt = session ? { session } : {};

    await cols.trips.updateOne(
      { _id: booking.tripId },
      {
        $pull: {
          "seats.$[].reservations": {
            bookingId: booking._id,
            status: "BOOKED",
          },
        },
        $set: { updatedAt: now },
      },
      opt
    );

    await cols.bookings.updateOne(
      { _id: booking._id },
      {
        $set: {
          status: "CANCELLED_BY_ADMIN",
          refundAmountBDT: booking.refundAmountBDT + refundAmountBDT,
          cancelledAt: now,
          updatedAt: now,
        },
      },
      opt
    );

    if (paidPayment?._id) {
      await cols.payments.updateOne(
        { _id: paidPayment._id },
        {
          $set: {
            status: "REFUNDED",
            refundAmountBDT: paidPayment.refundAmountBDT + refundAmountBDT,
            updatedAt: now,
          },
        },
        opt
      );
    }

    await cols.auditLogs.insertOne(auditDoc, opt);
  };

  if (options.mongoClient) {
    const session = options.mongoClient.startSession();
    try {
      await session.withTransaction(async () => {
        await applyCancel(session);
      });
    } finally {
      await session.endSession();
    }
  } else {
    await applyCancel();
  }

  return {
    booking: await formatBookingDto(updatedBooking),
    refundAmountBDT,
  };
}

interface RawBetterAuthUserDoc {
  _id?: ObjectId | string;
  id?: string;
  name?: string;
  email?: string;
  phone?: string | null;
  role?: string;
  emailVerified?: boolean;
  createdAt?: Date | string;
}

function formatAdminUserDto(doc: RawBetterAuthUserDoc): AdminUserDto {
  const id =
    typeof doc.id === "string" && doc.id
      ? doc.id
      : doc._id instanceof ObjectId
        ? doc._id.toHexString()
        : String(doc._id ?? "");
  const role: UserRole = doc.role === "ADMIN" ? "ADMIN" : "USER";
  const createdAt =
    doc.createdAt instanceof Date
      ? doc.createdAt.toISOString()
      : typeof doc.createdAt === "string"
        ? doc.createdAt
        : new Date().toISOString();

  return {
    id,
    name: doc.name ?? "Unnamed User",
    email: doc.email ?? "",
    phone: doc.phone ?? null,
    role,
    emailVerified: Boolean(doc.emailVerified),
    createdAt,
  };
}

export async function listAdminUsers(db: Db): Promise<AdminUserDto[]> {
  const docs = await db
    .collection<RawBetterAuthUserDoc>("user")
    .find({})
    .sort({ createdAt: -1 })
    .limit(100)
    .toArray();
  return docs.map(formatAdminUserDto);
}

export async function updateAdminUserRole(
  db: Db,
  adminUserIdRaw: string,
  targetUserIdRaw: string,
  role: UserRole,
  now: Date = new Date()
): Promise<AdminUserDto> {
  const targetId = targetUserIdRaw.trim();
  if (!targetId) {
    throw new AppError(400, "VALIDATION_ERROR", "Target user id is required.");
  }

  if (adminUserIdRaw === targetId && role !== "ADMIN") {
    throw new AppError(
      400,
      "SELF_DEMOTION_FORBIDDEN",
      "You cannot demote your own admin account."
    );
  }

  const userCol = db.collection<RawBetterAuthUserDoc>("user");
  const filter = ObjectId.isValid(targetId)
    ? { $or: [{ _id: new ObjectId(targetId) }, { id: targetId }] }
    : { id: targetId };

  const existing = await userCol.findOne(filter);
  if (!existing) {
    throw new AppError(404, "NOT_FOUND", "User not found.");
  }

  await userCol.updateOne(filter, {
    $set: { role, updatedAt: now },
  });

  const cols = getCollections(db);
  const actorId = ObjectId.isValid(adminUserIdRaw)
    ? new ObjectId(adminUserIdRaw)
    : null;
  await cols.auditLogs.insertOne({
    actorId,
    actorRole: "ADMIN",
    action: "ADMIN_USER_ROLE_UPDATED",
    resourceType: "USER",
    resourceId: targetId,
    metadata: {
      email: existing.email,
      previousRole: existing.role ?? "USER",
      newRole: role,
    },
    createdAt: now,
  });

  return formatAdminUserDto({ ...existing, role });
}
