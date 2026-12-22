/**
 * What search engines and link previews are told. The only file to edit when the
 * wording or the address changes.
 *
 * The address is Vercel's own production address, so it stays right if the
 * project is renamed or a domain is added. SITE_URL (optional) overrides it.
 */
const host = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || "portfolio-2027-kappa-mauve.vercel.app";

export const SITE = {
  url: `https://${host.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`,
  name: "SPECIMEN",
  title: "Neeraj Bachwani — Software Developer & Creative Technologist | SPECIMEN",
  description: "An experimental portfolio by Neeraj Bachwani, a software developer in Alberta, Canada, exploring creative technology, interactive 3D and digital craftsmanship.",
};
