type Member = { handle: string };

export function comparisonPath(me: Member, otherHandle: string): string {
  return `/${encodeURIComponent(me.handle)}/compare/${encodeURIComponent(otherHandle)}`;
}

// Accept only the directory, a numbered page or the current recipient's profile.
// The caller resolves the recipient again after the friendship action.
export function matchingActionPath(me: Member, candidate: Member | null, returnTo?: unknown): string {
  if (returnTo === '/matches' || /^\/matches\?page=[1-9]\d{0,3}$/.test(String(returnTo ?? ''))
    || (candidate && returnTo === `/${candidate.handle}`)) return String(returnTo);
  return candidate ? comparisonPath(me, candidate.handle) : '/matches';
}
