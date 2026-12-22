import type { MetadataRoute } from "next";
import { SITE } from "@/content/site";

/**
 * /archive is not listed on purpose. It answers with a noindex header, which a
 * crawler can only obey if it may read it, and naming a private door here would
 * advertise it. What keeps people out is the sign-in (src/proxy.ts, requireArchivist).
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${SITE.url}/sitemap.xml` };
}
