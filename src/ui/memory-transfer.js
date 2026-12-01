'use strict';

function mountMemoryTransfer(panel, data, onSave) {
  const section = document.createElement('details');
  section.className = 'memory-transfer';
  section.innerHTML = `<summary>Bring memory from another assistant</summary>
    <div class="memory-transfer-body">
      <p class="dialog-copy">Paste Talby’s prompt into Claude, ChatGPT or another assistant. It asks for answer preferences and routines you’ve shared.</p>
      <button class="secondary-button" type="button" data-copy>Copy Talby prompt</button>
      <label class="field" for="memory-import-reply">Assistant’s reply</label>
      <textarea id="memory-import-reply" rows="5" maxlength="8000" spellcheck="false" dir="auto" aria-describedby="memory-import-limit" data-input></textarea>
      <div class="memory-transfer-meta"><small id="memory-import-limit">Up to 8,000 characters. Review stays on this device.</small><small aria-hidden="true" data-count>0 / 8,000</small></div>
      <div class="memory-transfer-actions">
        <button class="primary-button" type="button" data-review>Review reply</button>
        <button class="text-button" type="button" data-clear hidden>Clear reply</button>
      </div>
      <p role="status" class="dialog-copy" data-copy-status></p>
      <p role="status" class="dialog-copy" data-status></p>
      <ul class="memory-transfer-results" aria-label="Suggested memories" data-items hidden></ul>
    </div>`;
  panel.append(section);
  const el = key => section.querySelector('[data-' + key + ']');
  const input = el('input'), review = el('review'), clear = el('clear'), list = el('items');
  const status = text => { el('status').textContent = text; };
  const profileId = data.profileId;
  let revision = 0;

  el('copy').onclick = async () => {
    const copy = el('copy');
    copy.disabled = true;
    el('copy-status').textContent = '';
    try {
      const prompt = await window.talby.memory({action:'transfer-prompt'});
      try {
        await navigator.clipboard.writeText(prompt);
        el('copy-status').textContent = 'Prompt copied. Paste it into your other assistant.';
      } catch {
        let field = el('manual');
        if (!field) {
          field = document.createElement('textarea');
          field.dataset.manual = '';
          field.readOnly = true;
          field.rows = 5;
          field.setAttribute('aria-label','Talby export prompt');
          copy.after(field);
        }
        field.value = prompt;
        if (ownsModal(field) && !panel.hidden) { field.focus(); field.select(); }
        el('copy-status').textContent = 'Select the Talby export prompt and press Ctrl+C to copy it.';
      }
    } catch (error) {
      el('copy-status').textContent = 'Couldn’t get the prompt. ' + error.message;
    } finally { copy.disabled = false; }
  };

  function updateReplyControls() {
    el('count').textContent = input.value.length.toLocaleString() + ' / 8,000';
    clear.hidden = input.value.length === 0;
  }

  function resetPreview() {
    revision++;
    review.disabled = false;
    review.textContent = 'Review reply';
    review.removeAttribute('aria-busy');
    list.replaceChildren();
    list.hidden = true;
    updateReplyControls();
    status('');
  }
  input.oninput = resetPreview;
  clear.onclick = () => {
    input.value = '';
    resetPreview();
    input.focus();
    status('Reply cleared.');
  };

  function addResult(item) {
    const row = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = item.label;
    label.dir = 'auto';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary-button';
    button.textContent = 'Save';
    button.setAttribute('aria-label','Save ' + item.label);
    button.onclick = async () => {
      const hadFocus = document.activeElement === button;
      const buttons = [...list.querySelectorAll('button:not(:disabled)')];
      buttons.forEach(control => { control.disabled = true; });
      input.readOnly = true;
      review.disabled = true;
      clear.disabled = true;
      button.textContent = 'Saving…';
      status('');
      try {
        const snapshot = await window.talby.memory({action:'transfer-save', line:item.line, profileId});
        const next = buttons.find(control => control !== button);
        button.textContent = 'Saved';
        button.dataset.saved = '';
        button.setAttribute('aria-label','Saved ' + item.label);
        row.dataset.saved = '';
        status('Saved ' + item.label + '.');
        onSave(item, snapshot);
        if (ownsModal(row) && !panel.hidden && hadFocus && (document.activeElement === document.body || document.activeElement === button)) {
          if (next) { next.disabled = false; next.focus({preventScroll:true}); }
          else review.focus({preventScroll:true});
        }
      } catch (error) {
        status('Couldn’t save this entry. ' + error.message);
        button.textContent = 'Save';
      } finally {
        input.readOnly = false;
        clear.disabled = false;
        review.disabled = false;
        buttons.filter(control => !Object.hasOwn(control.dataset,'saved')).forEach(control => { control.disabled = false; });
      }
    };
    row.append(label, button);
    list.append(row);
  }

  review.onclick = async () => {
    const reply = input.value.trim();
    if (!reply) {
      status('Paste your assistant’s reply to review it.');
      input.focus();
      return;
    }
    const current = ++revision;
    updateReplyControls();
    list.replaceChildren();
    list.hidden = true;
    review.disabled = true;
    review.setAttribute('aria-busy','true');
    review.textContent = 'Reviewing…';
    status('');
    try {
      const result = await window.talby.memory({action:'transfer-review', text:reply, profileId});
      if (current !== revision) return;
      const count = result.items.length, skipped = result.skipped;
      if (!count) {
        status('No supported memories found. Copy the Talby prompt and ask for a reply in its suggested format.');
        return;
      }
      for (const item of result.items) addResult(item);
      list.hidden = false;
      status(`${count} ${count === 1 ? 'entry' : 'entries'} to review.${skipped ? ` Skipped ${skipped} unsupported or repeated ${skipped === 1 ? 'line' : 'lines'}.` : ''} Save the entries you want to keep.`);
    } catch (error) {
      if (current === revision) status('Couldn’t review the reply. ' + error.message);
    } finally {
      if (current === revision) {
        review.disabled = false;
        review.removeAttribute('aria-busy');
        review.textContent = 'Review reply';
      }
    }
  };
}
