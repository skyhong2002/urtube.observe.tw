import type { Context, Hono } from 'hono';
import type { User, UserRegistry } from '../users.js';
import { matchingActionPath } from './paths.js';

export function registerFriendshipActions(
  app: Hono,
  registry: UserRegistry,
  sessionUser: (c: Context) => User | null,
  matchingActionError: (c: Context) => Response,
) {
  const comparisonAfterAction = (c: Context, me: User, actionToken: unknown, returnTo?: unknown) => {
    const candidate = registry.friendshipCandidateForAction(me, String(actionToken ?? ''));
    return c.redirect(matchingActionPath(me, candidate, returnTo));
  };

  app.post('/matches/request', async (c) => {
    const me = sessionUser(c);
    if (!me) return c.redirect('/auth/google?next=%2Fmatches');
    const form = await c.req.parseBody();
    try {
      registry.createMatchRequest(me, String(form.actionToken ?? ''));
      return comparisonAfterAction(c, me, form.actionToken, form.returnTo);
    } catch {
      return matchingActionError(c);
    }
  });

  app.post('/matches/respond', async (c) => {
    const me = sessionUser(c);
    if (!me) return c.redirect('/auth/google?next=%2Fmatches');
    const form = await c.req.parseBody();
    const response = String(form.response ?? '');
    if (response !== 'accept' && response !== 'decline') return matchingActionError(c);
    try {
      registry.respondToMatchRequest(me, String(form.requestToken ?? ''), response);
      return comparisonAfterAction(c, me, form.actionToken, form.returnTo);
    } catch {
      return matchingActionError(c);
    }
  });

  app.post('/matches/withdraw', async (c) => {
    const me = sessionUser(c);
    if (!me) return c.redirect('/auth/google?next=%2Fmatches');
    const form = await c.req.parseBody();
    try {
      registry.withdrawMatchRequest(me, String(form.requestToken ?? ''));
      return comparisonAfterAction(c, me, form.actionToken, form.returnTo);
    } catch {
      return matchingActionError(c);
    }
  });
}
