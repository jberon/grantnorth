export function publishedReminderUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
        (url.port && url.port !== "443") || !url.hostname.includes(".") ||
        /(?:\.replit\.dev|\.localhost|\.local|\.invalid)$/.test(url.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)) return null;
    return url.origin;
  } catch { return null; }
}

/** Operator-only configuration. Never derive email links from request headers,
 * development domains, account data, or an unverified URL typed into the UI.
 * REMINDER_APP_URL must come from the deployment tooling's primaryUrl.
 */
export function reminderRuntime() {
  const deliveryEnabled = process.env.REMINDER_DELIVERY_ENABLED === "true";
  const scheduler = process.env.REMINDER_SCHEDULER === "reserved-vm" ? "reserved-vm" as const : "disabled" as const;
  const publishedUrl = publishedReminderUrl(process.env.REMINDER_APP_URL);
  const reasons: string[] = [];
  if (!deliveryEnabled) reasons.push("Email delivery is not activated. Connect a designated Gmail sender before activation.");
  if (!publishedUrl) reasons.push("A published app URL verified through deployment setup is required for secure sign-in links.");
  if (scheduler === "disabled") reasons.push("An always-running Reserved VM scheduler must be configured. Preview or Autoscale timers are not a reliable reminder service.");
  if (!process.env.SESSION_SECRET) reasons.push("Secure recipient verification is not configured.");
  return { ready: reasons.length === 0, deliveryEnabled, scheduler, publishedUrl, reasons, provider: "Gmail" as const };
}
