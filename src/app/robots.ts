import type { MetadataRoute } from "next";

/**
 * Only the production deployment may be crawled. Unlisted, private and mature pages
 * are kept out of results by their own noindex metadata, so they stay crawlable here.
 */
export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL_ENV !== "production") {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: {
      userAgent: "*",
      // /api/og/ serves the social preview images.
      allow: ["/", "/api/og/"],
      disallow: ["/api/", "/admin", "/auth/", "/settings", "/library", "/kits", "/brands", "/sequences"],
    },
  };
}
