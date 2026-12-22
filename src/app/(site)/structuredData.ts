import { CONTACT } from "@/content/contact";
import { SITE } from "@/content/site";

/** Who made this, for search engines. Only what the page itself says. */
const graph = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE.url}/#website`,
      url: `${SITE.url}/`,
      name: SITE.name,
      alternateName: `${CONTACT.name}, ${SITE.name}`,
      description: SITE.description,
      inLanguage: "en-CA",
      author: { "@id": `${SITE.url}/#person` },
    },
    {
      "@type": "ProfilePage",
      "@id": `${SITE.url}/#page`,
      url: `${SITE.url}/`,
      name: SITE.title,
      isPartOf: { "@id": `${SITE.url}/#website` },
      mainEntity: {
        "@type": "Person",
        "@id": `${SITE.url}/#person`,
        name: CONTACT.name,
        url: `${SITE.url}/`,
        jobTitle: "Software Developer",
        description: CONTACT.role,
        ...(CONTACT.email && { email: `mailto:${CONTACT.email}` }),
        homeLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressRegion: CONTACT.region.province, addressCountry: CONTACT.region.country } },
        alumniOf: { "@type": "CollegeOrUniversity", name: "Southern Alberta Institute of Technology", alternateName: "SAIT" },
        sameAs: [CONTACT.github, CONTACT.linkedin].filter(Boolean),
      },
    },
  ],
};

/** `<` is escaped so no value can ever close the script it is printed in. */
export const structuredData = JSON.stringify(graph).replace(/</g, "\\u003c");
