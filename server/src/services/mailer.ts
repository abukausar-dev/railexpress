import nodemailer from "nodemailer";
import { getEnv } from "../config/env.js";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const sentDevEmails: EmailMessage[] = [];

export function getSentDevEmails(): EmailMessage[] {
  return [...sentDevEmails];
}

export function clearSentDevEmails(): void {
  sentDevEmails.length = 0;
}

export async function sendAuthEmail(message: EmailMessage): Promise<void> {
  const env = getEnv();

  if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: env.EMAIL_FROM,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return;
  }

  sentDevEmails.push(message);
  if (env.NODE_ENV === "development") {
    console.info(
      `[RailExpress Mailer - Dev Preview]\nTo: ${message.to}\nSubject: ${message.subject}\n${message.text}`
    );
  }
}

async function sendTransactionalEmailSafe(message: EmailMessage): Promise<void> {
  try {
    await sendAuthEmail(message);
  } catch (err) {
    console.error("[RailExpress Mailer] Failed to send transactional email:", err);
  }
}

export async function sendBookingConfirmedEmail(input: {
  to: string;
  pnr: string;
  trainLabel: string;
  corridor: string;
  seatIds: string[];
  totalAmountBDT: number;
}): Promise<void> {
  const env = getEnv();
  const ticketUrl = `${env.CLIENT_ORIGIN.replace(/\/+$/, "")}/bookings/${encodeURIComponent(input.pnr)}`;
  const text = `Your RailExpress ticket is confirmed!\nPNR: ${input.pnr}\nTrain: ${input.trainLabel}\nRoute: ${input.corridor}\nSeats: ${input.seatIds.join(", ")}\nTotal Paid: BDT ${input.totalAmountBDT}\nView E-Ticket: ${ticketUrl}`;
  await sendTransactionalEmailSafe({
    to: input.to,
    subject: `RailExpress E-Ticket Confirmed — ${input.pnr}`,
    text,
    html: `<p>Your RailExpress ticket is confirmed!</p><p><strong>PNR:</strong> ${input.pnr}<br/><strong>Train:</strong> ${input.trainLabel}<br/><strong>Route:</strong> ${input.corridor}<br/><strong>Seats:</strong> ${input.seatIds.join(", ")}<br/><strong>Total Paid:</strong> ৳${input.totalAmountBDT}</p><p><a href="${ticketUrl}">Open Printable QR E-Ticket</a></p>`,
  });
}

export async function sendBookingCancelledEmail(input: {
  to: string;
  pnr: string;
  cancelledSeatIds: string[];
  refundAmountBDT: number;
  isPartial?: boolean;
  reason?: string;
}): Promise<void> {
  const scope = input.isPartial ? "Partial Seat Cancellation" : "Ticket Cancelled";
  const text = `${scope} for PNR ${input.pnr}.\nReleased Seats: ${input.cancelledSeatIds.join(", ")}\nRefund Processed: BDT ${input.refundAmountBDT}${input.reason ? `\nReason: ${input.reason}` : ""}`;
  await sendTransactionalEmailSafe({
    to: input.to,
    subject: `RailExpress ${scope} — ${input.pnr}`,
    text,
    html: `<p><strong>${scope}</strong> for PNR <strong>${input.pnr}</strong>.</p><p>Released Seats: ${input.cancelledSeatIds.join(", ")}<br/>Refund Processed: <strong>৳${input.refundAmountBDT}</strong></p>`,
  });
}

export async function sendBookingRescheduledEmail(input: {
  to: string;
  pnr: string;
  newTrainLabel: string;
  newSeatIds: string[];
  fareDifferenceBDT: number;
  refundAmountBDT: number;
}): Promise<void> {
  const deltaNote =
    input.fareDifferenceBDT > 0
      ? `Upgrade Paid: BDT ${input.fareDifferenceBDT}`
      : input.refundAmountBDT > 0
        ? `Fare Difference Refunded: BDT ${input.refundAmountBDT}`
        : "Fare Difference: BDT 0";
  const text = `Your RailExpress journey (PNR ${input.pnr}) has been rescheduled.\nNew Train: ${input.newTrainLabel}\nNew Seats: ${input.newSeatIds.join(", ")}\n${deltaNote}`;
  await sendTransactionalEmailSafe({
    to: input.to,
    subject: `RailExpress Journey Rescheduled — ${input.pnr}`,
    text,
    html: `<p>Your RailExpress journey (<strong>${input.pnr}</strong>) has been rescheduled.</p><p><strong>New Train:</strong> ${input.newTrainLabel}<br/><strong>New Seats:</strong> ${input.newSeatIds.join(", ")}<br/>${deltaNote}</p>`,
  });
}
