// Import first. Fixes the clock and the configuration so that two versions of
// the product render the same synthetic data at the same moment.
export const NOW = Date.parse('2026-12-23T04:00:00.000Z');
// Below the range the system hands out to other programs.
export const PORT = Number(process.env.UX_PORT ?? 18990);
export const ORIGIN = `http://127.0.0.1:${PORT}`;

Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_PATH: ':memory:', USERS_DATABASE_PATH: ':memory:',
  INGEST_TOKEN: 'synthetic-ingest-token-with-32-characters',
  YOUTUBE_PRIVATE_DATA_KEY: 'synthetic-private-data-key-32-characters',
  YOUTUBE_CAPTURE_TOKEN: 'synthetic-capture-token-with-32-characters',
  PUBLIC_BASE_URL: ORIGIN,
  OWNER_HANDLE: 'sample-public', OWNER_NAME: 'Sample Member',
  MAX_USERS: '200', SIGNUP_PER_HOUR_PER_IP: '500',
  SIGNUP_ENABLED: process.env.UX_SIGNUP_CLOSED ? 'false' : 'true',
  GOOGLE_LOGIN_CLIENT_ID: 'synthetic-client', GOOGLE_LOGIN_CLIENT_SECRET: 'synthetic-secret',
  YOUTUBE_API_KEY: '', AI_API_KEY: '', TZ: 'Asia/Taipei',
});

const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length) super(...(args as [number]));
    else super(NOW);
  }
  static override now(): number { return NOW; }
}
globalThis.Date = FixedDate as DateConstructor;
