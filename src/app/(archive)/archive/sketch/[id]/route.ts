import { getArchivist } from "@/lib/server/archive/session";
import { SKETCH_BUCKET } from "@/lib/server/supabase";

/**
 * Authenticated download of an archived sketch (the stored lossless WebP),
 * named after its entry number. Checked on the server; never cached.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };

export async function GET(_req: Request, ctx: RouteContext<"/archive/sketch/[id]">) {
  const who = await getArchivist();
  if (!who) return new Response("Unauthorized", { status: 401, headers: PRIVATE });

  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response("Not found", { status: 404, headers: PRIVATE });

  const { data: row } = await who.db
    .from("unbuilt_submissions")
    .select("number, sketch_path")
    .eq("id", id)
    .maybeSingle();
  if (!row?.sketch_path) return new Response("Not found", { status: 404, headers: PRIVATE });

  const { data: file, error } = await who.db.storage.from(SKETCH_BUCKET).download(row.sketch_path);
  if (error || !file) return new Response("Not found", { status: 404, headers: PRIVATE });

  const name = `specimen-nb-unbuilt-${String(row.number).padStart(4, "0")}.webp`;
  return new Response(file, {
    headers: {
      ...PRIVATE,
      "Content-Type": "image/webp",
      "Content-Disposition": `attachment; filename="${name}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
