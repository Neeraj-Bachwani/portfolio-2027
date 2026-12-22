import type { STATUSES } from "@/lib/inquiry";

export const STATUS_LABEL: Record<(typeof STATUSES)[number], string> = { new: "New", in_progress: "In progress", replied: "Replied", closed: "Closed" };
