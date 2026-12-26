const SETTINGS_KEY = 'captureSettings';
const DEFAULT_ENDPOINT = 'https://urtube.observe.tw/api/ingest/youtube/capture';
const form = document.querySelector('#settings');
const endpoint = document.querySelector('#endpoint');
const token = document.querySelector('#token');
const enabled = document.querySelector('#enabled');
const autoSync = document.querySelector('#auto-sync');
const googleAccount = document.querySelector('#google-account');
const result = document.querySelector('#result');

document.querySelector('#version').textContent = `v${chrome.runtime.getManifest().version}`;

async function load() {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  const settings = stored[SETTINGS_KEY] ?? {};
  endpoint.value = settings.endpoint ?? DEFAULT_ENDPOINT;
  token.value = settings.token ?? '';
  enabled.checked = settings.enabled ?? true;
  autoSync.checked = settings.autoSync ?? true;
  googleAccount.value = settings.googleAccount ?? '';
}

function values() {
  const url = new URL(endpoint.value);
  if (
    url.protocol !== 'https:'
    || url.hostname !== 'urtube.observe.tw'
    || url.pathname !== '/api/ingest/youtube/capture'
  ) {
    throw new Error('connection-settings');
  }
  const tokenValue = token.value.trim();
  if (tokenValue.length < 32) throw new Error('connection-code');
  const googleAccountValue = googleAccount.value.trim();
  if (googleAccountValue && !googleAccountValue.includes('@')) {
    throw new Error(urtubeT.googleAccountInvalid);
  }
  return {
    endpoint: url.toString().replace(/\/$/, ''),
    token: tokenValue,
    enabled: enabled.checked,
    autoSync: autoSync.checked,
    googleAccount: googleAccountValue,
  };
}

// The background worker applies settings so that a new connection code
// switches accounts atomically, and pausing takes effect in open tabs.
async function save(settings) {
  const response = await chrome.runtime.sendMessage({ type: 'settings-save', settings });
  if (!response?.ok) throw new Error(response?.error || 'connection-settings');
}

const fields = [
  [endpoint, '#endpoint-error', urtubeT.invalidEndpoint],
  [token, '#token-error', urtubeT.invalidToken],
  [googleAccount, '#google-account-error', urtubeT.googleAccountInvalid],
];
function markField([field, selector, message]) {
  document.querySelector(selector).textContent = message;
  const advanced = field.closest?.('details');
  if (advanced) advanced.open = true;
  field.ariaInvalid = 'true';
  field.focus();
}
for (const entry of fields) {
  const [field, selector] = entry;
  field.addEventListener('invalid', event => {
    event.preventDefault();
    markField(entry);
  });
  field.addEventListener('input', () => {
    document.querySelector(selector).textContent = '';
    field.ariaInvalid = 'false';
  });
}
form.addEventListener('input', () => { result.textContent = ''; });

function readFields() {
  try { return values(); } catch (error) {
    const invalid = error.message === urtubeT.googleAccountInvalid ? fields[2]
      : error.message === 'connection-code' ? fields[1] : fields[0];
    markField(invalid);
    result.textContent = '';
    return null;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const settings = readFields();
  if (!settings) return;
  result.classList.toggle('error', false);
  result.textContent = urtubeT.saving;
  try {
    await save(settings);
    result.textContent = urtubeT.saved;
  } catch (error) {
    result.classList.toggle('error', true);
    result.textContent = urtubeErrorMessage(error);
  }
});

document.querySelector('#test').addEventListener('click', async () => {
  try {
    const settings = readFields();
    if (!settings) return;
    result.classList.toggle('error', false);
    result.textContent = urtubeT.testing;
    const response = await chrome.runtime.sendMessage({ type: 'connection-test', settings });
    if (!response?.ok) throw new Error(response?.error || 'Connection test failed');
    result.textContent = urtubeT.connectionReady;
    // Manual setup path: a working connection that has never synced starts
    // its first sync immediately, same as one-click provisioning.
    const status = await chrome.storage.local.get('lifelogSyncStatus');
    if (!status.lifelogSyncStatus?.lastSuccessAt) {
      await save(settings);
      const started = await chrome.runtime.sendMessage({ type: 'lifelog-sync-start' });
      if (!started?.ok && !/already running/i.test(started?.error ?? '')) {
        throw new Error(started?.error || 'Sync failed');
      }
    }
  } catch (error) {
    result.classList.toggle('error', true);
    result.textContent = urtubeErrorMessage(error);
  }
});

void load();
