import { createHmac, timingSafeEqual } from "node:crypto";
import type { reminderDeliveries } from "@workspace/db";

export type Delivery = typeof reminderDeliveries.$inferSelect;
// Retain this delivery identifier namespace across the display-name change.
export const reminderMessageId = (id: string) => `<municipal-reminder-${id}@municipal-grant-ai.invalid>`;

export function verificationCode(id: string, email: string, secret: string): string {
  if (!secret) throw new Error("Recipient verification is not configured");
  return (createHmac("sha256", secret).update(`reminder-verification:${id}:${email}`).digest().readUInt32BE(0) % 100_000_000).toString().padStart(8, "0");
}

export function constantEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a), bb = Buffer.from(b);
  return aa.length === bb.length && timingSafeEqual(aa, bb);
}

export function reminderLink(baseUrl: string, organizationId: string, path: string) {
  const url = new URL(path, baseUrl);
  url.searchParams.set("workspaceId", organizationId);
  return url.href;
}

export function emailContent(job: Delivery, baseUrl: string, targetPath: string, secret: string) {
  const settings = reminderLink(baseUrl, job.organizationId, "/settings");
  if (job.kind === "verification") {
    return {
      subject: "Verify your GrantNorth reminder email",
      text: `You requested email verification in GrantNorth.\n\nYour verification code is ${verificationCode(job.id, job.recipientEmail, secret)}.\nIt expires 15 minutes after your request and works only while signed in to the account that requested it.\n\nOpen Team & settings: ${settings}\n\nVerifying your email does not enable reminders. If you did not request this, ignore this message.`,
    };
  }
  if (job.kind === "test") {
    return {
      subject: "GrantNorth — authorized reminder test",
      text: `This is the one test email you requested in Team & settings. No grant information, draft content, or attachments are included.\n\nOpen your reminder settings (sign-in required): ${settings}\n\nReceiving this test does not change your reminder preferences.`,
    };
  }
  const kind = { grant: "saved-grant deadline", task: "assigned task", milestone: "award reporting milestone" }[job.kind];
  return {
    subject: `GrantNorth — ${kind} reminder`,
    text: `A ${kind} in your municipal workspace has a recorded date of ${job.dueDate}.\n\nYou requested a reminder ${job.leadDays} day(s) before that date, at ${String(job.sendHour).padStart(2, "0")}:00 in ${job.timezone}.\nThis is a calendar-date reminder, not an exact funder cutoff. Check the official notice or reporting instructions for the actual time and timezone.\n\nOpen the record (sign-in and current municipality membership required): ${reminderLink(baseUrl, job.organizationId, targetPath)}\n\nNo titles, notes, draft text, deliverables, or attachments are included in this email.\nChange or turn off your reminders: ${settings}`,
  };
}

export function rawEmail(from: string, to: string, jobId: string, content: { subject: string; text: string }): string {
  if ([from, to].some((v) => /[\r\n<>]/.test(v)) || /[\r\n]/.test(content.subject)) throw new Error("Invalid email header");
  const encodedSubject = `=?UTF-8?B?${Buffer.from(content.subject).toString("base64")}?=`;
  const body = Buffer.from(content.text).toString("base64").match(/.{1,76}/g)?.join("\r\n") ?? "";
  return Buffer.from([
    `From: GrantNorth <${from}>`, `To: <${to}>`, `Message-ID: ${reminderMessageId(jobId)}`,
    `Subject: ${encodedSubject}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64", "Auto-Submitted: auto-generated", "", body,
  ].join("\r\n")).toString("base64url");
}
