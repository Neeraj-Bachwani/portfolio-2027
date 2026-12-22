import type { MetadataRoute } from "next";
import { SITE } from "@/content/site";

/** The portfolio is one page. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE.url}/` }];
}
