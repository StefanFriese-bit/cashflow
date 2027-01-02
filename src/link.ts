// The family's link: the address of the groceries page with the groceries-only key behind the # (that part is never
// sent to any website). It stays in the address, so the icon a phone saves opens the page with it.
export const familyUrl = (key: string, origin = location.origin) => `${origin}/cashflow/groceries/#k=${key}`;

/** The key out of a whole link, or on its own. */
export function keyFrom(text: string): string | null {
  return /(?:^|#k=)(github_pat_[A-Za-z0-9_]+)\s*$/.exec(text.trim())?.[1] || null;
}
