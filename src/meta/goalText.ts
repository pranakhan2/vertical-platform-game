/**
 * Fills goal text templates used by quests and achievements.
 *
 * Placeholders: `{target}` → the number, `{s}` → "s" unless the number is 1
 * (so "Reach {target} Summit{s}" reads "Reach 1 Summit" / "Reach 3 Summits").
 */

/** Returns `template` with `{target}` and `{s}` filled for `target`. */
export function goalText(template: string, target: number): string {
  return template.replace(/\{target\}/g, String(target)).replace(/\{s\}/g, target === 1 ? '' : 's');
}
