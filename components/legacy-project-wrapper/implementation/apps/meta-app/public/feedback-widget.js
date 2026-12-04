(() => {
  if (document.getElementById('aviation-feedback-button')) return;
  const host = location.hostname.split('.')[0];
  const app = document.currentScript?.dataset.aviationApp ||
    (host === 'kmlab' ? 'flight-track-analyzer' : host);
  const style = document.createElement('style');
  style.textContent = `
    #aviation-feedback-button{position:static;display:block;min-height:44px;margin:1rem;font:inherit;background:#123c64;color:white;border:1px solid white;border-radius:8px;padding:9px 13px;cursor:pointer;box-shadow:0 2px 8px #0003}
    #aviation-feedback-button:focus-visible,#aviation-feedback-dialog button:focus-visible{outline:3px solid #d97706;outline-offset:3px}
    #aviation-feedback-dialog{box-sizing:border-box;max-height:calc(100dvh - 2rem);overflow:auto;z-index:2147483647;border:1px solid #567;border-radius:10px;max-width:min(90vw,500px);width:100%;padding:20px}
    #aviation-feedback-dialog textarea{box-sizing:border-box;width:100%;max-width:100%;resize:vertical;min-height:130px;margin:8px 0}
    #aviation-feedback-dialog button{min-height:44px;padding:8px 12px;font:inherit;cursor:pointer}
    #aviation-feedback-dialog [hidden]{display:none!important}
    #aviation-feedback-dialog menu{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;padding:0}
  `;
  document.head.appendChild(style);
  const button = document.createElement('button');
  button.id = 'aviation-feedback-button';
  button.type = 'button';
  button.textContent = 'Submit feedback';
  const dialog = document.createElement('dialog');
  dialog.id = 'aviation-feedback-dialog';
  dialog.innerHTML = '<form><h2>Submit feedback</h2><p>Your comment will create an issue in the Aviation repository with this app and page attached.</p><label for="aviation-feedback-message">Feedback</label><textarea id="aviation-feedback-message" required maxlength="4000"></textarea><p role="status" id="aviation-feedback-status"></p><menu><button type="button" id="aviation-feedback-cancel">Cancel</button><button type="submit">Submit issue</button></menu></form>';
  document.body.append(button, dialog);
  const form = dialog.querySelector('form');
  const status = dialog.querySelector('#aviation-feedback-status');
  const close = dialog.querySelector('#aviation-feedback-cancel');
  const submit = form.querySelector('[type=submit]');
  const message = dialog.querySelector('textarea');
  let submitted = false;
  button.onclick = () => {
    if (submitted) {
      submitted = false;
      status.replaceChildren();
      message.value = '';
      message.disabled = false;
      close.textContent = 'Cancel';
      submit.hidden = false;
      submit.disabled = false;
    }
    dialog.showModal();
    if (!message.disabled) message.focus();
  };
  close.onclick = () => dialog.close();
  form.onsubmit = async event => {
    event.preventDefault();
    if (submitted || submit.disabled) return;
    submit.disabled = true;
    message.disabled = true;
    close.textContent = 'Close';
    status.textContent = 'Submitting…';
    try {
      const response = await fetch('https://meta-app.jordanhubbard.net/api/feedback', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app, page: location.pathname, title: document.title,
          message: dialog.querySelector('textarea').value }),
      });
      if (!response.ok) throw new Error(`Submission failed (${response.status})`);
      const issue = await response.json();
      const issueURL = new URL(issue.url);
      if (!Number.isSafeInteger(issue.number) || issue.number < 1 ||
          issueURL.protocol !== 'https:' || issueURL.username || issueURL.password) {
        throw new Error('The feedback service returned an invalid issue receipt');
      }
      status.replaceChildren('Created issue ', Object.assign(document.createElement('a'),
        { href: issueURL.href, textContent: `#${issue.number}`, target: '_blank', rel: 'noopener noreferrer' }));
      submitted = true;
      message.value = '';
      message.disabled = true;
      submit.hidden = true;
      close.textContent = 'Close';
      close.focus();
    } catch (error) {
      status.textContent = String(error);
      message.disabled = false;
      close.textContent = 'Cancel';
    } finally { submit.disabled = submitted; }
  };
})();
