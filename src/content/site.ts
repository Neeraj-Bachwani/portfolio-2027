/**
 * What search engines and link previews are told. The only file to edit when the
 * wording or the address changes.
 *
 * The address is the public one on every deployment, previews included, so that
 * search engines only ever learn of one. SITE_URL (optional) overrides it.
 */
const host = process.env.SITE_URL || "specimen-nb.vercel.app";

export const SITE = {
  url: `https://${host.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`,
  name: "SPECIMEN",
  title: "Neeraj Bachwani — Software Developer & Creative Technologist | SPECIMEN",
  description: "An experimental portfolio by Neeraj Bachwani, a software developer in Alberta, Canada, exploring creative technology, interactive 3D and digital craftsmanship.",
};
