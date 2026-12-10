import type { Request } from "express";
import { z } from "zod";

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function fail(status: number, message: string): never { throw new HttpError(status, message); }
export function idParam(req: Request): string { return z.string().uuid().parse(req.params.id); }
export function textId(req: Request): string { return z.string().min(1).max(100).parse(req.params.id); }
export function dateValid(value: string | null | undefined, name = "Date"): void {
  if (!value) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
    fail(400, `${name} must be a valid calendar date (YYYY-MM-DD).`);
  }
}
export function dateRange(start?: string | null, end?: string | null): void {
  dateValid(start, "Start date"); dateValid(end, "End date");
  if (start && end && start > end) fail(400, "End date must be on or after start date.");
}
export function currency(value: number, label = "Amount"): string {
  if (!Number.isFinite(value) || value < 0 || Number(value.toFixed(2)) !== value) fail(400, `${label} must be non-negative and use no more than two decimal places.`);
  return value.toFixed(2);
}
export function safeUrl(url: string | null | undefined): void {
  if (!url) return;
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
  } catch { fail(400, "Source and website links must be valid HTTP or HTTPS URLs without credentials."); }
}
export const usStates = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC AS GU MP PR VI".split(" "));
