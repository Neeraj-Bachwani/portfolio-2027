/**
 * How to reach Neeraj. The only file to edit when a detail changes: the contact
 * section, the credits, the email alerts and the data for search engines all
 * read it.
 *
 * Set a detail to null to take it off the site.
 */
export const CONTACT = {
  name: "Neeraj Bachwani",
  role: "Software developer and creative technologist",
  place: "Alberta, Canada",
  region: { province: "Alberta", country: "CA" },
  /** Public address. New inquiries are announced here too. */
  email: "specimen.nb.studio@gmail.com" as string | null,
  github: "https://github.com/Neeraj-Bachwani" as string | null,
  linkedin: "https://www.linkedin.com/in/neeraj-bachwani-320b7229b/" as string | null,
  /** A PDF in /public, e.g. "/Neeraj_Bachwani_Resume.pdf". */
  resume: "/Neeraj_Bachwani_Resume.pdf" as string | null,
  availability: "open to opportunities & collaborations" as string | null,
};
