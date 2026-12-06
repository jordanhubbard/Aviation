(() => {
  'use strict';
  const limits = { body: 65536, pairs: 16, key: 64, value: 16384, response: 8192 };
  const knownRefusals = new Set([400, 401, 411, 413, 415, 422]);
  const accountPath = /^\/api\/v2\/forms\/admin\/users(?:\/[0-9]+\/(?:edit|delete))?$/;
  const aircraftPath = /^\/api\/v2\/forms\/admin\/aircraft(?:\/[0-9]+\/(?:edit|delete))?$/;
  const maintenancePath = /^\/api\/v2\/forms\/admin\/maintenance-records(?:\/[0-9]+\/(?:edit|delete))?$/;
  const encoder = new TextEncoder();
  function normalize(value) { return value.replace(/\r\n|\r|\n/g, '\r\n'); }
  function internalUrl(value) {
    if (typeof value !== 'string' || !value || value.length > 4096) throw new Error('Unverified location');
    const target = new URL(value, location.href);
    if (!/^https?:$/.test(target.protocol) || target.origin !== location.origin || target.username || target.password || target.hash) throw new Error('Unverified location');
    return target;
  }
  function encode(form, submitter) {
    const entries = submitter ? new FormData(form, submitter) : new FormData(form);
    const values = new URLSearchParams(); let count = 0;
    for (const [rawKey, rawValue] of entries) {
      if (++count > limits.pairs) throw new Error('This form could not be verified. Reload it before submitting.');
      if (typeof rawValue !== 'string') throw new Error('File uploads are not supported in this form.');
      // A string longer than the byte ceiling cannot fit; refuse before making
      // a second large encoded copy of a pasted draft.
      if (rawKey.length > limits.key || rawValue.length > limits.value) throw new Error(rawKey === 'notes' ? 'Notes are too long. Shorten them before submitting.' : 'This form contains too much text. Shorten it before submitting.');
      const key = normalize(rawKey), value = normalize(rawValue);
      if (encoder.encode(key).byteLength > limits.key || encoder.encode(value).byteLength > limits.value) throw new Error(key === 'notes' ? 'Notes are too long. Shorten them before submitting.' : 'This form contains too much text. Shorten it before submitting.');
      values.append(key, value);
    }
    const body = values.toString();
    if (encoder.encode(body).byteLength > limits.body) throw new Error('This form is too large. Shorten notes before submitting.');
    return body;
  }
  function encodeAircraft(form, submitter) {
    const source = submitter ? new FormData(form, submitter) : new FormData(form);
    const body = new FormData(); let count = 0, files = 0;
    const seen = new Set();
    for (const [rawKey, rawValue] of source) {
      if (++count > 32 || seen.has(rawKey) || rawKey.length > 64 || encoder.encode(rawKey).byteLength > 64) throw new Error('The aircraft form fields could not be verified.');
      seen.add(rawKey);
      if (typeof rawValue !== 'string') {
        if (++files > 1 || rawKey !== 'image' || rawValue.size > 5242880 || encoder.encode(rawValue.name).byteLength > 255) throw new Error('Choose one PNG/JPEG photo up to 5 MiB.');
        body.append(rawKey, rawValue, rawValue.name);
      } else {
        if (rawValue.length > limits.value) throw new Error('This aircraft field is too long.');
        const value = normalize(rawValue);
        if (encoder.encode(value).byteLength > limits.value) throw new Error('This aircraft field is too long.');
        body.append(rawKey, value);
      }
    }
    return body;
  }
  async function json(response) {
    const reader = response.body.getReader(); const chunks = []; let size = 0, count = 0, complete = false;
    try {
      for (;;) {
        const item = await reader.read(); if (item.done) { complete = true; break; }
        size += item.value.byteLength;
        if (size > limits.response || ++count > 1024) throw new Error('Unverified response');
        chunks.push(item.value);
      }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } finally {
      // Cancel only an incomplete response; an already consumed saved outcome
      // must not be interrupted as its confirmed navigation starts.
      try { if (!complete) await reader.cancel(); } finally { reader.releaseLock(); }
    }
  }
  const adminBookingPath = /^\/api\/v2\/forms\/admin\/bookings(?:\/[1-9][0-9]{0,18}\/(?:edit|delete))?$/;
  function initialize() {
    document.querySelectorAll('form[data-bounded-form]').forEach(form => {
      if (form.dataset.boundedReady) return;
      form.dataset.boundedReady = 'true';
      const message = form.querySelector('[data-bounded-form-status]');
      const review = form.querySelector('[data-bounded-form-review]');
      if (!message || !review) return;
      const modal = form.closest('.modal');
      const state = { pending: false, locked: false, saved: false };
      const original = new Map([...form.querySelectorAll('input, select, textarea, button'), ...(modal?.querySelectorAll('[data-bs-dismiss="modal"]') || [])].map(control => [control, control.disabled]));
      function busy() {
        form.setAttribute('aria-busy', String(state.pending));
        for (const [control, disabled] of original) {
          const submit = control.matches('button:not([type]), button[type="submit"], input[type="submit"], input[type="image"]');
          control.disabled = disabled || state.pending || state.saved || (state.locked && submit);
        }
      }
      function tell(value, focus = true) {
        message.textContent = value; message.hidden = false;
        if (focus) { message.focus({ preventScroll: true }); message.scrollIntoView({ block: 'nearest' }); }
      }
      function unknown(account = false, aircraft = false, maintenance = false) {
        state.locked = true; review.hidden = false;
        tell(maintenance ? 'The maintenance record outcome could not be confirmed. Review records before trying again. Your entries are still here.' : aircraft ? 'The aircraft outcome could not be confirmed. Review the fleet before trying again. Your entries are still here.' : account ? 'The account outcome could not be confirmed. Review users before trying again. Your non-secret entries are still here.' : 'The outcome could not be confirmed. Review your requests before trying again. Your draft is still here.');
      }
      if (modal) modal.addEventListener('hide.bs.modal', event => { if (state.pending) event.preventDefault(); });
      document.addEventListener('submit', async event => {
        if (event.target !== form || event.defaultPrevented) return;
        event.preventDefault();
        if (state.pending || state.locked) return;
        let action, destination, body, account = false, aircraft = false, maintenance = false, adminBooking = false, multipart = false;
        try {
          if (!form.reportValidity()) return;
          action = internalUrl(event.submitter?.getAttribute('formaction') || form.action);
          account = accountPath.test(action.pathname);
          aircraft = aircraftPath.test(action.pathname);
          maintenance = maintenancePath.test(action.pathname);
          adminBooking = adminBookingPath.test(action.pathname);
          if ((!/^\/api\/v2\/forms\/(booking|recurring|recurring-schedules|waitlist)$/.test(action.pathname) && !account && !aircraft && !maintenance && !adminBooking) || action.search) throw new Error('This form could not be verified. Reload it before submitting.');
          const method = event.submitter?.getAttribute('formmethod') || form.method;
          const mime = event.submitter?.getAttribute('formenctype') || form.enctype;
          multipart = aircraft && !action.pathname.endsWith('/delete') && mime === 'multipart/form-data';
          if (method.toLowerCase() !== 'post' || (!multipart && mime !== 'application/x-www-form-urlencoded')) throw new Error('Use the registered form representation to submit this request.');
          destination = internalUrl(form.dataset.boundedReviewUrl);
          review.href = destination.href;
          body = multipart ? encodeAircraft(form, event.submitter) : encode(form, event.submitter);
        } catch (error) { tell(error instanceof Error ? error.message : 'This form could not be verified.'); return; }
        const refused = status => knownRefusals.has(status) || ((account || aircraft || maintenance || adminBooking) && [403, 404, 409].includes(status));
        state.pending = true; message.hidden = false; message.textContent = 'Submitting…'; review.hidden = true; busy();
        const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const response = await fetch(action.href, { method: 'POST', redirect: 'error', credentials: 'same-origin', signal: controller.signal,
            headers: multipart ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body });
          if (!(response.headers.get('content-type') || '').toLowerCase().includes('application/json')) {
            await response.body?.cancel();
            if (refused(response.status)) {
              tell(account ? 'Your form or session was refused. Your non-secret entries are still here; review them before signing in again or submitting.' : response.status === 400 || response.status === 401 ? 'Your form or session could not be verified. Copy your draft before signing in again or reloading.' : 'The form was refused. Your draft is still here; check it before submitting again.');
              return;
            }
            unknown(account, aircraft, maintenance); return;
          }
          const data = await json(response);
          if (response.status === 201 && data?.status === 'success' && data.outcome === 'saved') {
            const next = typeof data.next === 'string' && data.next.length <= 1024 ? internalUrl(data.next) : null;
            if (!next || next.href !== destination.href) { unknown(account, aircraft, maintenance); return; }
            state.locked = true; state.saved = true; review.hidden = false;
            tell(maintenance ? 'Maintenance record change saved. Opening records…' : aircraft ? 'Aircraft change saved. Opening the fleet…' : account ? 'Account change saved. Opening users…' : 'Request saved. Opening your requests…', false);
            location.assign(next.href); return;
          }
          if (refused(response.status) && data?.status === 'error' && (data.outcome === undefined || data.outcome === 'refused')) {
            tell(typeof data.message === 'string' && data.message.length <= 256 ? data.message : 'The form was refused. Your draft is still here.');
            if (response.status === 401) review.hidden = false;
            return;
          }
          unknown(account, aircraft, maintenance);
        } catch { unknown(account, aircraft, maintenance); }
        finally {
          clearTimeout(timer);
          if (account) for (const field of form.querySelectorAll('input[type="password"]')) field.value = '';
          state.pending = false; busy();
        }
      });
      busy();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true }); else initialize();
})();
