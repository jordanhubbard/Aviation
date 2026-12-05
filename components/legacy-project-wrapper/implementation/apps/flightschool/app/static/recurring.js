(() => {
  'use strict';
  function initialize() {
    const root = document.getElementById('recurring-manager');
    if (!root || root.dataset.initialized) return;
    root.dataset.initialized = 'true';
    const element = document.getElementById('recurringEditModal');
    if (!globalThis.bootstrap?.Modal) {
      document.getElementById('recurring-page-status').textContent = 'The schedule editor is unavailable. Reload this page before changing a schedule.';
      root.querySelectorAll('[data-recurring-action]').forEach(button => { button.disabled = true; });
      return;
    }
    const modal = bootstrap.Modal.getOrCreateInstance(element);
    const form = document.getElementById('recurring-edit-form');
    const message = document.getElementById('recurring-edit-status');
    const pageStatus = document.getElementById('recurring-page-status');
    const fields = document.getElementById('recurring-edit-fields');
    const save = document.getElementById('recurring-save');
    const remove = document.getElementById('recurring-delete-confirm');
    const refresh = document.getElementById('recurring-read-again');
    const state = { busy: false, mutation: false, locked: false, id: null, revision: null, mode: null, trigger: null, hardReload: false, epoch: 0 };
    const admin = root.dataset.admin === 'true';
    function busy(value, mutation = false) {
      state.busy = value; state.mutation = value && mutation;
      root.setAttribute('aria-busy', String(value));
      root.querySelectorAll('[data-recurring-action], [data-bs-target="#createRecurringModal"]').forEach(button => { button.disabled = value; });
      form.querySelectorAll('input, select').forEach(input => { input.disabled = value || state.locked; });
      save.disabled = remove.disabled = value || state.locked;
      refresh.disabled = value;
      element.querySelectorAll('[data-bs-dismiss="modal"]').forEach(button => { button.disabled = state.mutation; });
    }
    function url(id) {
      if (!/^[1-9][0-9]{0,18}$/.test(id)) throw new Error('Invalid schedule identity.');
      const target = new URL(root.dataset.recordUrl.replace('__RECORD__', id), location.href);
      if (!/^https?:$/.test(target.protocol) || target.origin !== location.origin || target.username || target.password || target.hash) throw new Error('Invalid schedule location.');
      return target.href;
    }
    async function send(method, payload) {
      const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 10000);
      let reader;
      try {
        const headers = { accept: 'application/json' };
        if (method !== 'GET') { headers['X-CSRFToken'] = form.elements.namedItem('csrf_token').value; headers['If-Match'] = '"' + state.revision + '"'; }
        if (payload !== undefined) headers['content-type'] = 'application/json';
        const response = await fetch(url(state.id), { method, credentials: 'same-origin', headers,
          ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}), signal: controller.signal });
        if (response.redirected || !(response.headers.get('content-type') || '').includes('application/json')) {
          state.hardReload = true; await response.body?.cancel(); throw new Error('Your session or schedule response could not be verified. Sign in again and read the schedule.');
        }
        reader = response.body.getReader(); const chunks = []; let bytes = 0, count = 0;
        for (;;) { const value = await reader.read(); if (value.done) break; bytes += value.value.byteLength; count++;
          if (bytes > 8192 || count > 1024) throw new Error('The schedule response exceeds this editor’s limit.'); chunks.push(value.value); }
        const raw = new Uint8Array(bytes); let offset = 0; for (const chunk of chunks) { raw.set(chunk, offset); offset += chunk.length; }
        const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
        if (!response.ok || data?.status !== 'success') throw new Error(typeof data?.message === 'string' ? data.message.slice(0, 256) : 'The schedule request failed.');
        if (method !== 'DELETE' && (!data.booking || data.booking.id !== state.id || !/^[a-f0-9]{64}$/.test(data.revision)
          || response.headers.get('etag') !== '"' + data.revision + '"')) throw new Error('The schedule identity or revision could not be verified.');
        return data;
      } finally { clearTimeout(timer); if (reader) { try { await reader.cancel(); } finally { reader.releaseLock(); } } }
    }
    function option(name, value, label) {
      const control = form.elements.namedItem(name), text = value ?? '';
      control.querySelectorAll('[data-current-only]').forEach(item => item.remove());
      if (text && ![...control.options].some(item => item.value === text)) { const item = new Option(label, text); item.dataset.currentOnly = 'true'; control.add(item); }
      control.value = text;
    }
    async function read() {
      if (state.busy) return;
      const epoch = ++state.epoch;
      pageStatus.textContent = 'Loading recurring schedule…'; message.textContent = '';
      state.locked = true; state.hardReload = false; refresh.textContent = 'Read schedule again'; busy(true);
      try {
        const data = await send('GET'), record = data.booking;
        if (epoch !== state.epoch) { pageStatus.textContent = 'Schedule read dismissed.'; return; }
        state.revision = data.revision;
        option('aircraft_id', record.aircraft_id, 'Current aircraft (not currently selectable)');
        option('instructor_id', record.instructor_id, 'Current instructor (not currently selectable)');
        for (const name of ['day_of_week', 'start_time', 'duration_hours', 'start_date', 'end_date']) form.elements.namedItem(name).value = record[name] ?? '';
        if (admin) form.elements.namedItem('status').value = record.status;
        fields.hidden = state.mode === 'delete'; document.getElementById('recurring-delete-notice').hidden = state.mode !== 'delete';
        save.hidden = state.mode !== 'edit'; remove.hidden = state.mode !== 'delete'; refresh.hidden = true;
        document.getElementById('recurring-edit-title').textContent = state.mode === 'delete' ? 'Delete recurring schedule' : 'Edit recurring schedule';
        state.locked = false; pageStatus.textContent = ''; modal.show(state.trigger);
      } catch (error) { if (epoch !== state.epoch) pageStatus.textContent = 'Schedule read dismissed.'; else { pageStatus.textContent = 'Could not read the schedule. ' + (error instanceof Error ? error.message : 'Read it again before retrying.'); message.textContent = pageStatus.textContent; } }
      finally {
        busy(false);
        if (!state.locked && element.classList.contains('show'))
          (state.mode === 'delete' ? remove : form.elements.namedItem('aircraft_id')).focus({ preventScroll: true });
        else if (!refresh.hidden && element.classList.contains('show')) refresh.focus({ preventScroll: true });
      }
    }
    async function change(method) {
      if (state.busy || state.locked || !state.revision) return;
      if (method === 'PUT' && !form.reportValidity()) return;
      const payload = method === 'PUT' ? { aircraft_id: form.elements.namedItem('aircraft_id').value,
        instructor_id: form.elements.namedItem('instructor_id').value || null,
        day_of_week: Number(form.elements.namedItem('day_of_week').value), start_time: form.elements.namedItem('start_time').value,
        duration_hours: Number(form.elements.namedItem('duration_hours').value), start_date: form.elements.namedItem('start_date').value,
        end_date: form.elements.namedItem('end_date').value || null, ...(admin ? { status: form.elements.namedItem('status').value } : {}) } : undefined;
      message.textContent = 'Saving…'; busy(true, true);
      try { await send(method, payload); location.reload(); }
      catch (error) { state.locked = true; refresh.hidden = false; refresh.textContent = state.hardReload ? 'Reload page' : 'Read schedule again'; message.textContent = (error instanceof Error ? error.message : 'The outcome is unknown.') + ' Read the schedule again before retrying. No request will be replayed automatically.'; }
      finally {
        busy(false);
        if (state.locked && !refresh.hidden && element.classList.contains('show')) refresh.focus({ preventScroll: true });
      }
    }
    root.querySelectorAll('[data-recurring-action]').forEach(button => button.addEventListener('click', () => {
      if (state.busy) return; state.id = button.dataset.recurringId; state.mode = button.dataset.recurringAction; state.trigger = button; state.revision = null; void read();
    }));
    form.addEventListener('submit', event => { event.preventDefault(); void change('PUT'); });
    remove.addEventListener('click', () => { void change('DELETE'); }); refresh.addEventListener('click', () => { if (state.hardReload) location.reload(); else void read(); });
    element.addEventListener('hide.bs.modal', event => { if (state.mutation) event.preventDefault(); else state.epoch++; });
    element.addEventListener('hidden.bs.modal', () => { if (state.trigger?.isConnected) state.trigger.focus({ preventScroll: true }); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true }); else initialize();
})();
