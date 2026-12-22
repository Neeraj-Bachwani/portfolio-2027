# Sound

Every sound on this site is original and computed at runtime from the formulas in
`src/lib/audio/synth.ts`. There are no recordings, samples, libraries or music, so there is
nothing to license or credit.

| File | What it does |
| --- | --- |
| `engine.ts` | The only audio system. Off until asked, one remembered choice, two faders (`world`, `touch`), a limiter, one stage per section, sleep when nothing is awake |
| `synth.ts` / `synth.worker.ts` | The sounds themselves, made in a worker when a section is close |
| `kit.ts` | Building blocks for scores, and the one pair of ears the page has |
| `hero.ts` | The sculpture: resonance, a tone when it is turned, cracks and glyphs driven by scroll |
| `unbuilt.ts` | The notebook: a quiet table, pencil speed, paper, stamp. Typing is silent |
| `shrine.ts` | THE_BUILT: fixed sources the camera walks past, channel changes |
| `otherEnd.ts` | THE_OTHER_END. Going up, the forward-only sounds stay silent and the receiver is put down |

HUMAN_AFTER_ALL and the magazine pages are silent on purpose.

To balance the layers: `audio.level("world" | "touch", 0..1)`. To balance the shrine against
the final act: `LEVEL` in `shrine.ts`.
