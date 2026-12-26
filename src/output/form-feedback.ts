// Leave native submissions available when scripts cannot run. Each preference
// has its own endpoint, so an edit must enable only that form's Save button.
//
// The page must never look more private than the server is. defaultChecked is
// therefore only ever the value the server confirmed: each request carries the
// value fixed when it was sent, edits made meanwhile stay unsaved, and a
// request without a clear answer is sent again whatever the switch says.
export const preferenceFeedbackScript = String.raw`(()=>{
  const section = document.querySelector('#settings-privacy');
  if (!section) return;
  const forms = [...section.querySelectorAll('form')];
  const bar = section.querySelector('[data-save-all]');
  const switchOf = form => form.querySelector('input[type=checkbox]');
  const sending = new Map(), unsure = new Set(), saved = new Set();
  const changed = form => switchOf(form).checked !== switchOf(form).defaultChecked;
  const open = form => unsure.has(form) || changed(form);
  const text = bar ? JSON.parse(bar.dataset.text) : {};
  const word = (form, on) => on ? form.dataset.on : form.dataset.off;
  const describe = form => {
    const now = switchOf(form).checked, value = sending.get(form);
    const line = value !== undefined ? now === value ? text.sending : text.sendingEdited
      : unsure.has(form) ? text.unsure : changed(form) ? text.unsaved : saved.has(form) ? text.saved : '';
    return line.replace('{saved}', word(form, switchOf(form).defaultChecked)).replace('{sent}', word(form, value)).replace('{now}', word(form, now));
  };
  const refresh = () => {
    for (const form of forms) form.querySelector('button[type=submit]').disabled = !changed(form);
    if (!bar) return;
    for (const form of forms) {
      const state = form.querySelector('[data-state]'), line = describe(form);
      if (state.textContent !== line) state.textContent = line;
      // The closed group sums up what is stored, not what is being edited.
      const summary = section.querySelector('[data-saved=' + switchOf(form).name + ']');
      if (summary) summary.textContent = unsure.has(form) ? text.unknown : word(form, switchOf(form).defaultChecked);
    }
    bar.hidden = !sending.size && !forms.some(open);
  };
  if (bar && typeof fetch === 'function') {
    // Three endpoints, one decision: a single bar saves whatever changed.
    for (const form of forms) form.querySelector('button[type=submit]').hidden = true;
    const button = bar.querySelector('button'), note = bar.querySelector('[data-save-note]'), label = button.textContent, idle = note.textContent;
    button.addEventListener('click', async () => {
      if (sending.size) return;
      const batch = forms.filter(open).map(form => [form, new URLSearchParams(new FormData(form))]);
      if (!batch.length) return;
      for (const [form] of batch) { sending.set(form, switchOf(form).checked); saved.delete(form); }
      // An earlier "currently public" notice may stop being true from here on.
      const earlier = section.querySelector('#settings-feedback'); if (earlier) earlier.hidden = true;
      button.disabled = true; button.textContent = button.dataset.saving; note.textContent = idle;
      refresh();
      let last = '', failed = 0;
      for (const [form, body] of batch) {
        try {
          const response = await fetch(form.action, { method: 'POST', body, credentials: 'same-origin', cache: 'no-store', signal: globalThis.AbortSignal?.timeout?.(20000) });
          if (!response.ok || new URL(response.url).pathname !== '/account') throw new Error('not saved');
          switchOf(form).defaultChecked = sending.get(form);
          unsure.delete(form); saved.add(form); last = response.url;
        } catch { unsure.add(form); failed++; }
        sending.delete(form);
        refresh();
      }
      if (!failed && !forms.some(open)) {
        // Nothing can be edited between the last answer and the fresh page.
        section.inert = true;
        const target = new URL(last);
        if (target.pathname === location.pathname && target.search === location.search) location.reload(); else location.assign(last);
        return;
      }
      note.textContent = failed ? button.dataset.failed : button.dataset.edited;
      button.disabled = false; button.textContent = label;
    });
  }
  for (const form of forms) form.addEventListener('change', () => {
    refresh();
    // The bar may just have appeared on top of the switch that was pressed.
    if (bar && !bar.hidden) switchOf(form).scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  });
  addEventListener('pageshow', event => { if (event?.persisted) location.reload(); else refresh(); });
  refresh();
})();`;

// Keep draft data in this page only; never persist private profile fields.
export const unsavedProfileScript = String.raw`(()=>{
  const form = document.querySelector('#profile-form');
  if (!form) return;
  const snapshot = () => JSON.stringify([...new FormData(form)]);
  const original = snapshot();
  const save = form.querySelector('button[type=submit]');
  let submitting = false;
  const dirty = () => form.dataset.unsaved === 'true' || snapshot() !== original;
  const warn = event => {
    if (submitting || !dirty()) return;
    event.preventDefault();
    event.returnValue = '';
  };
  const refresh = () => {
    const changed = dirty();
    save.disabled = !changed;
    if (!submitting && changed) addEventListener('beforeunload', warn);
    else removeEventListener('beforeunload', warn);
  };
  // Click also covers adding/removing/reordering rows without text input.
  for (const type of ['input', 'change', 'click']) form.addEventListener(type, refresh);
  form.addEventListener('submit', event => { if (!event.defaultPrevented) { submitting = true; refresh(); } });
  addEventListener('pageshow', () => { submitting = false; refresh(); });
  refresh();
})();`;

// Files over data-direct-max are sent in chunks to an upload session first
// (Cloudflare refuses request bodies over 100 MB), then the form is submitted
// naming that session instead of carrying the file. Without fetch, or for
// smaller files, the form posts the file as before.
export const uploadFeedbackScript = String.raw`(()=>{
  const form = document.querySelector('[data-takeout-form]');
  if (!form) return;
  const input = form.querySelector('input[type=file]');
  const button = form.querySelector('button[type=submit]');
  const session = form.querySelector('input[name=upload]');
  // Keep the live status outside the busy form so progress is announced
  // immediately instead of waiting for aria-busy to be cleared.
  const status = document.getElementById('takeout-status');
  const label = button.textContent;
  const fileError = form.querySelector('[data-file-error]') || status;
  input.addEventListener('invalid', event => {
    if (!input.files?.length || !fileError.textContent) return;
    event.preventDefault();
    input.focus();
  });
  const validate = () => {
    const file = input.files?.[0];
    const error = file && !file.name.toLowerCase().endsWith('.zip') ? form.dataset.invalidFile
      : file && file.size > Number(form.dataset.maxBytes) ? form.dataset.tooLarge : '';
    input.setCustomValidity(error);
    status.textContent = '';
    fileError.textContent = error;
    input.ariaInvalid = String(Boolean(error));
    return !error;
  };
  input.addEventListener('change', validate);
  let submitting = false;
  const reset = () => {
    submitting = false;
    form.removeAttribute('aria-busy');
    button.disabled = false;
    button.textContent = label;
    input.disabled = false;
    if (session) session.value = '';
  };
  const failure = async response => {
    try { return (await response.json()).error || form.dataset.uploadFailed; } catch { return form.dataset.uploadFailed; }
  };
  const chunked = async file => {
    const base = form.dataset.chunkStart;
    let id = '';
    try {
      const started = await fetch(base, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ size: file.size, name: file.name }) });
      if (!started.ok) throw new Error(await failure(started));
      const upload = await started.json();
      id = upload.id;
      for (let offset = 0; offset < file.size; offset += upload.chunkBytes) {
        const end = Math.min(file.size, offset + upload.chunkBytes);
        const response = await fetch(base + '/' + encodeURIComponent(id) + '/chunk?offset=' + offset, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream' }, body: file.slice(offset, end) });
        if (!response.ok) throw new Error(await failure(response));
        status.textContent = form.dataset.progress.replace('{percent}', String(Math.floor(end / file.size * 100)));
      }
      status.textContent = form.dataset.wait;
      session.value = id;
      // The file was sent already; the form carries only the session.
      input.disabled = true;
      form.submit();
    } catch (error) {
      if (id) fetch(base + '/' + encodeURIComponent(id) + '/cancel', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      reset();
      status.textContent = error && error.message ? error.message : form.dataset.uploadFailed;
    }
  };
  form.addEventListener('submit', event => {
    if (event.defaultPrevented) return;
    if (submitting) { event.preventDefault(); return; }
    if (!validate()) { event.preventDefault(); input.reportValidity(); return; }
    submitting = true;
    form.setAttribute('aria-busy', 'true');
    button.disabled = true;
    button.textContent = form.dataset.uploading;
    status.textContent = form.dataset.wait;
    const file = input.files?.[0];
    if (file && session && typeof fetch === 'function' && file.size > Number(form.dataset.directMax)) {
      event.preventDefault();
      status.textContent = form.dataset.progress.replace('{percent}', '0');
      chunked(file);
    }
  });
  addEventListener('pageshow', () => {
    reset();
    validate();
  });
})();`;
