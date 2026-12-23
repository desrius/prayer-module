import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
export const passageSchema = z.object({
  bookId: z.string().regex(/^[A-Z0-9]{3}$/),
  chapter: z.number().int().min(1).max(200),
  startVerse: z.number().int().min(1).max(200).optional(),
  endVerse: z.number().int().min(1).max(200).optional()
}).strict().refine((p) => p.endVerse === undefined || (p.startVerse !== undefined && p.endVerse >= p.startVerse));
export type PrayerPassage = z.infer<typeof passageSchema>;
export const prayerInputSchema = z.object({
  title: text(200).min(1), description: text(5000), subject: text(200), context: text(100),
  groups: z.array(text(100).min(1)).max(20), labels: z.array(text(100).min(1)).max(20),
  passage: passageSchema.nullable(),
  passages: z.array(passageSchema).max(20).optional(),
  status: z.enum(["active", "answered", "paused", "archived"])
}).strict();
export type PrayerInput = z.infer<typeof prayerInputSchema>;
export type Prayer = PrayerInput & {
  passages: PrayerPassage[];
  id: string; createdAt: string; updatedAt: string; lastPrayedAt: string | null; answeredAt: string | null;
};
export type PrayerDetail = { prayer: Prayer; updates: { id: string; body: string; createdAt: string }[]; events: { id: string; occurredAt: string; eventType: "prayed" | "status_changed"; status: Prayer["status"] | null }[] };

export function dailyFocus(prayers: readonly Prayer[], date: string, count = 5): string[] {
  const active = prayers.filter((p) => p.status === "active");
  const hash = (id: string) => {
    let value = 2166136261;
    for (const char of `${date}:${id}`) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
    return value >>> 0;
  };
  active.sort((a, b) => (a.lastPrayedAt ?? "").localeCompare(b.lastPrayedAt ?? "") || hash(a.id) - hash(b.id) || a.id.localeCompare(b.id));
  const selected: Prayer[] = [];
  while (active.length && selected.length < count) {
    const contexts = new Set(selected.map((p) => p.context).filter(Boolean));
    const diverse = selected.length ? active.findIndex((p) => p.context && !contexts.has(p.context)) : 0;
    selected.push(...active.splice(diverse < 0 ? 0 : diverse, 1));
  }
  return selected.map((p) => p.id);
}
