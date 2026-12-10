export const base = `https://${process.env.REPLIT_DEV_DOMAIN}`;
if (!process.env.REPLIT_DEV_DOMAIN || process.env.NODE_ENV === "production") throw new Error("Verification is restricted to the development preview.");
export class PreviewBrowser {
  cookies = new Map();
  workspaceId = null;
  async request(path, { method = "GET", body, csrf = true, origin = base, workspaceId = this.workspaceId } = {}) {
    const accountMutation = method === "POST" && /^\/auth\/(register|sign-in|recover|sign-out)$/.test(path);
    let accountCsrf;
    if (accountMutation && csrf) {
      const challenge = await this.request("/auth/challenge");
      if (challenge.status !== 200) return challenge;
      accountCsrf = challenge.data.csrfToken;
    }
    const headers = { Cookie: [...this.cookies].map(([key, value]) => `${key}=${value}`).join("; "), Origin: origin };
    if (body !== undefined || accountMutation) headers["Content-Type"] = "application/json";
    if (accountCsrf) headers["x-auth-csrf-token"] = accountCsrf;
    if (csrf && this.cookies.has("mg_csrf")) headers["x-csrf-token"] = this.cookies.get("mg_csrf");
    if (workspaceId) headers["x-municipality-id"] = workspaceId;
    const response = await fetch(`${base}/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(path.endsWith("/draft") ? 150000 : 45000) });
    for (const cookie of response.headers.getSetCookie()) {
      const [first] = cookie.split(";"); const separator = first.indexOf("=");
      const key = first.slice(0, separator), value = first.slice(separator + 1);
      if (!value) this.cookies.delete(key);
      else this.cookies.set(key, value);
    }
    const data = response.headers.get("content-type")?.includes("json") ? await response.json() : await response.text();
    if (response.ok && (path === "/workspace" || path === "/workspace/switch")) this.workspaceId = data.municipality?.id ?? null;
    if (response.ok && path === "/municipalities" && method === "POST") this.workspaceId = data.id;
    if (response.ok && path === "/invitations/join") this.workspaceId = data.municipalityId;
    return { status: response.status, data, headers: response.headers };
  }
}
