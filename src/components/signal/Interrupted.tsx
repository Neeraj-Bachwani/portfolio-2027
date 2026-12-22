"use client";

import { useEffect, useState } from "react";
import { DeadAir } from "./DeadAir";
import { Reconnect } from "./Reconnect";

/**
 * What went wrong, as far as a visitor can do something about it. Never what
 * the error says: that is for the console. (Pages that don't exist have
 * app/global-not-found; a graphics context that fails or a scene that can't be
 * fetched never gets here: the section shows its photographs and tries again,
 * see components/scene/Place and lib/persist.)
 */
const KINDS = {
  offline: { code: "ERR_NET // CARRIER LOST", line: "your connection dropped. try again once it's back." },
  part: { code: "ERR_LOAD // INCOMPLETE SIGNAL", line: "a piece of this page didn't arrive. trying again usually helps." },
  unexpected: { code: "ERR_500 // UNEXPECTED FAULT", line: "something went wrong on our end." },
};
function kindOf(error: unknown): keyof typeof KINDS {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "offline";
  const said = error instanceof Error ? `${error.name} ${error.message}` : "";
  return /chunk|dynamically imported|importing a module|failed to fetch|load failed|networkerror/i.test(said) ? "part" : "unexpected";
}

export function Interrupted({ error }: { error: unknown }) {
  const [kind] = useState(() => kindOf(error));
  useEffect(() => console.error(error), [error]);
  const { code, line } = KINDS[kind];
  return (
    <DeadAir
      picture="interrupted"
      code={code}
      title={<span className="long">Transmission interrupted.</span>}
      controls={
        <>
          {/* a whole new page: code that broke while it was loading stays broken, however often it is only rendered again */}
          <button type="button" className="da-dial" onClick={() => window.location.reload()}>
            Try again
          </button>
          <Reconnect className="da-link">return home</Reconnect>
        </>
      }
    >
      {line}
    </DeadAir>
  );
}
