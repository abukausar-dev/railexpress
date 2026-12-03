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
