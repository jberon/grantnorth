import { ReplitConnectors } from "@replit/connectors-sdk";
import { z } from "zod";
import { rawEmail, reminderMessageId } from "./content";

export class MailFailure extends Error {
  constructor(public disposition: "retry" | "failed" | "uncertain", message: string) { super(message); }
}
export interface MailProvider {
  getSender(): Promise<string>;
  send(from: string, to: string, id: string, content: { subject: string; text: string }): Promise<string>;
  findSent(from: string, to: string, id: string): Promise<string | null>;
}

async function gmail(path: string, init: RequestInit = {}) {
  // A fresh connector client per operation: the SDK supplies/refreshed identity,
  // never an application-cached OAuth token. Its only retry is a definite 401.
  const proxyFetch = new ReplitConnectors().createProxyFetch("google-mail");
  return proxyFetch(`/gmail/v1/users/me${path}`, { ...init, signal: AbortSignal.timeout(15_000), redirect: "error" });
}
function rejection(status: number, isSend: boolean): MailFailure {
  if (status === 429) return new MailFailure("retry", "Gmail rate limit reached. A safe retry is scheduled.");
  if (status === 401 || status === 403) return new MailFailure("failed", "Gmail authorization or send permission is unavailable. Reconnect the designated sender before retrying.");
  if (status === 400 || status === 404 || status === 422) return new MailFailure("failed", `Gmail rejected the request (HTTP ${status}). Check the sender connection before retrying.`);
  return new MailFailure(isSend ? "uncertain" : "retry", isSend
    ? "Gmail did not confirm the send. The message may have been accepted; automatic resending is blocked to prevent duplicates."
    : "Gmail could not be reached before sending. A safe retry is scheduled.");
}

export const gmailProvider: MailProvider = {
  async getSender() {
    try {
      const response = await gmail("/profile");
      if (!response.ok) throw rejection(response.status, false);
      const data = await response.json() as { emailAddress?: string };
      const parsed = z.string().email().safeParse(data.emailAddress);
      if (!parsed.success) throw new MailFailure("failed", "The connected Gmail sender has no valid email address.");
      return parsed.data.trim().toLowerCase();
    } catch (error) {
      if (error instanceof MailFailure) throw error;
      throw new MailFailure("retry", "The Gmail connection is missing or unavailable. No email was sent. Connect or reconnect the designated sender.");
    }
  },
  async send(from, to, id, content) {
    try {
      const response = await gmail("/messages/send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw: rawEmail(from, to, id, content) }),
      });
      if (!response.ok) throw rejection(response.status, true);
      const data = await response.json() as { id?: string };
      if (!data.id || typeof data.id !== "string") throw new Error("Missing message ID");
      return data.id;
    } catch (error) {
      if (error instanceof MailFailure) throw error;
      // Never automatically retry a timeout, lost response, malformed success
      // or 5xx for Gmail's non-idempotent messages.send operation.
      throw new MailFailure("uncertain", "The send outcome is unknown. It may already have been accepted by Gmail. Use Check Gmail; this message will not be automatically resent.");
    }
  },
  async findSent(from, to, id) {
    if (await this.getSender() !== from) throw new MailFailure("failed", "The connected sender mailbox changed. Reconnect the original mailbox to check this message.");
    const params = new URLSearchParams({ q: `rfc822msgid:${reminderMessageId(id).slice(1, -1)}`, labelIds: "SENT", maxResults: "2" });
    const response = await gmail(`/messages?${params}`);
    if (!response.ok) throw rejection(response.status, false);
    const data = await response.json() as { messages?: { id: string }[] };
    for (const message of data.messages ?? []) {
      const query = new URLSearchParams({ format: "metadata" });
      for (const header of ["Message-ID", "To"]) query.append("metadataHeaders", header);
      const detail = await gmail(`/messages/${encodeURIComponent(message.id)}?${query}`);
      if (!detail.ok) throw rejection(detail.status, false);
      const record = await detail.json() as { labelIds?: string[]; payload?: { headers?: { name: string; value: string }[] } };
      const headers = record.payload?.headers ?? [];
      const messageId = headers.find((h) => h.name.toLowerCase() === "message-id")?.value.trim();
      const recipient = headers.find((h) => h.name.toLowerCase() === "to")?.value.trim().replace(/^<|>$/g, "").toLowerCase();
      if (record.labelIds?.includes("SENT") && messageId === reminderMessageId(id) && recipient === to.toLowerCase()) return message.id;
    }
    return null;
  },
};
