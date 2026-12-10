const LOCAL_ORIGIN = "https://return-path.invalid";

/** Normalize before validating; control characters and dot segments can change a URL's destination. */
export function getSafeReturnTo(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return "/";
  try {
    const target = new URL(value, LOCAL_ORIGIN);
    const decoded = new URL(decodeURIComponent(target.pathname), LOCAL_ORIGIN);
    if (target.origin !== LOCAL_ORIGIN || decoded.origin !== LOCAL_ORIGIN || /^\/api(?:\/|$)/.test(decoded.pathname)) return "/";
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return "/";
  }
}
