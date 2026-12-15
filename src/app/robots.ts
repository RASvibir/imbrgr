import type { MetadataRoute } from "next";

/** Disallow all crawling until launch readiness is signed off by a human. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
