"use client";

import { Show, type ShowProps } from "../Show";
import { BuiltWorld } from "./BuiltWorld";

/** The live layer of THE_BUILT. Client only (see hooks/useScene). */
export default function BuiltCanvas(props: ShowProps) {
  return <Show world={BuiltWorld} {...props} />;
}
