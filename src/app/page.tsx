import { SiteNav } from "@/components/ui/SiteNav";
import { Hero } from "@/sections/hero/Hero";
import { HumanAfterAll } from "@/sections/about/HumanAfterAll";
import { AboutSpread } from "@/sections/about/AboutSpread";

export default function Home() {
  return (
    <>
      <SiteNav />
      <main>
        <Hero />
        <HumanAfterAll />
        <AboutSpread />
      </main>
    </>
  );
}
