import { SiteNav } from "@/components/ui/SiteNav";
import { Hero } from "@/sections/hero/Hero";
import { HumanAfterAll } from "@/sections/about/HumanAfterAll";
import { AboutSpread } from "@/sections/about/AboutSpread";
import { Built } from "@/sections/built/Built";
import { ContactLanding } from "@/sections/built/ContactLanding";

export default function Home() {
  return (
    <>
      <SiteNav />
      <main>
        <Hero />
        <HumanAfterAll />
        <AboutSpread />
        <Built />
        <ContactLanding />
      </main>
    </>
  );
}
