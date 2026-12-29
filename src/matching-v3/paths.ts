type Member = { handle: string };

export function comparisonPath(me: Member, otherHandle: string): string {
  return `/${encodeURIComponent(me.handle)}/compare/${encodeURIComponent(otherHandle)}`;
}

// Also served to the browser. Keep this predicate self-contained: the client
// extracts a decoded page, while the server checks the entire submitted path.
export function isNumberedDirectoryPath(path: string): boolean {
  return /^\/matches\?page=[1-9]\d{0,3}$/.test(path);
}

// Accept only the directory, a numbered page or the current recipient's profile.
// The caller resolves the recipient again after the friendship action.
export function matchingActionPath(me: Member, candidate: Member | null, returnTo?: unknown): string {
  if (returnTo === '/matches' || isNumberedDirectoryPath(String(returnTo ?? ''))
    || (candidate && returnTo === `/${candidate.handle}`)) return String(returnTo);
  return candidate ? comparisonPath(me, candidate.handle) : '/matches';
}
