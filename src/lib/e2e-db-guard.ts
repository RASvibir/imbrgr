/**
 * Refuses to let e2e tooling (migrate deploy, seed, test server) touch a
 * non-local database. The e2e seed creates a SUPERADMIN with a known password.
 */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function isLocalDatabaseUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const hostParam = parsed.searchParams.get("host");
  if (hostParam) {
    // libpq style: ?host=/tmp for a unix socket, or an explicit host
    return hostParam.startsWith("/") || LOCAL_HOSTS.has(hostParam.toLowerCase());
  }
  const host = parsed.hostname.toLowerCase();
  return host === "" || LOCAL_HOSTS.has(host);
}

/** Throws unless every provided URL points at a local database. Never echoes credentials. */
export function assertLocalDatabaseUrls(urls: Array<string | undefined>, context: string): void {
  for (const url of urls) {
    if (!url) continue;
    if (!isLocalDatabaseUrl(url)) {
      let host = "unparseable";
      try {
        host = new URL(url).hostname || "unknown";
      } catch {
        /* keep placeholder */
      }
      throw new Error(
        `${context}: refusing to run against non-local database host "${host}". ` +
          `Unset DATABASE_URL/DATABASE_URL_UNPOOLED or point them at localhost.`,
      );
    }
  }
}
