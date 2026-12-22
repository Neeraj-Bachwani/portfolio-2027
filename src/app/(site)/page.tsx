import { ScrollGuide } from "@/components/guide/ScrollGuide";
import { SiteNav } from "@/components/ui/SiteNav";
import { Hero } from "@/sections/hero/Hero";
import { HumanAfterAll } from "@/sections/about/HumanAfterAll";
import { AboutSpread } from "@/sections/about/AboutSpread";
import { Built } from "@/sections/built/Built";
import { End } from "@/sections/end/End";

export default function Home() {
  return (
    <>
      <SiteNav />
      <main>
        <Hero />
        <HumanAfterAll />
        <AboutSpread />
        <Built />
        <End />
      </main>
      <ScrollGuide />
    </>
  );
}
