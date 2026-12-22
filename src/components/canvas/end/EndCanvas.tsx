"use client";

import { Show, type ShowProps } from "../Show";
import { EndWorld } from "./EndWorld";

/** The live layer of THE_OTHER_END. Client only (see hooks/useScene). */
export default function EndCanvas(props: ShowProps) {
  return <Show world={EndWorld} {...props} />;
}
