'use strict';

function mountMemoryTransfer(panel, data, onSave) {
  const section = document.createElement('details');
  section.className = 'memory-transfer';
  section.innerHTML = `<summary>Bring memory from another assistant</summary>
    <div class="memory-transfer-body">
      <p class="dialog-copy">1. Copy the prompt. 2. Paste it into ChatGPT, Claude, Gemini or any assistant you use. 3. Paste its reply here. You review every item before Talby keeps it, and private details like health, passwords and phone numbers are left out.</p>
      <button class="secondary-button" type="button" data-copy>Copy Talby prompt</button>
      <label class="field" for="memory-import-reply">Assistant’s reply</label>
      <textarea id="memory-import-reply" rows="5" maxlength="16000" spellcheck="false" dir="auto" aria-describedby="memory-import-limit" data-input></textarea>
      <div class="memory-transfer-meta"><small id="memory-import-limit">Up to 16,000 characters. Review stays on this device.</small><small aria-hidden="true" data-count>0 / 16,000</small></div>
      <div class="memory-transfer-actions">
        <button class="primary-button" type="button" data-review>Review reply</button>
        <button class="text-button" type="button" data-clear hidden>Clear reply</button>
      </div>
      <p role="status" class="dialog-copy" data-copy-status></p>
      <p role="status" class="dialog-copy" data-status></p>
      <ul class="memory-transfer-results" aria-label="Suggested memories" data-items hidden></ul>
      <button class="primary-button" type="button" data-save-all hidden>Save all</button>
      <h4 class="memory-facts-title" data-facts-title hidden>What Talby knows about you</h4>
      <ul class="memory-facts" aria-label="Saved facts" data-facts></ul>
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
    el('count').textContent = input.value.length.toLocaleString() + ' / 16,000';
    clear.hidden = input.value.length === 0;
  }

  function resetPreview() {
    revision++;
    review.disabled = false;
    review.textContent = 'Review reply';
    review.removeAttribute('aria-busy');
    list.replaceChildren();
    list.hidden = true;
    el('save-all').hidden = true;
    updateReplyControls();
    status('');
  }
  // Saved facts, each removable. Refreshed after every save.
  function renderFacts(facts) {
    const host = el('facts');
    host.replaceChildren();
    el('facts-title').hidden = !facts.length;
    for (const fact of facts) {
      const row = document.createElement('li');
      const text = document.createElement('span'); text.dir = 'auto'; text.textContent = fact.category + ' · ' + fact.text;
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'text-button'; remove.textContent = 'Remove';
      remove.setAttribute('aria-label', 'Remove ' + fact.text);
      remove.onclick = async () => {
        remove.disabled = true;
        try { const snapshot = await window.talby.memory({action:'remove-fact', id:fact.id}); renderFacts(snapshot?.facts || []); status('Removed.'); }
        catch (error) { remove.disabled = false; status('Couldn’t remove it. ' + error.message); }
      };
      row.append(text, remove); host.append(row);
    }
  }
  renderFacts(data.facts || []);
  el('save-all').onclick = async () => {
    const pending = [...list.querySelectorAll('li:not([data-saved]) button.secondary-button:not(:disabled)')];
    el('save-all').disabled = true;
    for (const button of pending) { if (!button.isConnected) break; await button.onclick(); }
    el('save-all').disabled = false;
    el('save-all').hidden = !list.querySelector('li:not([data-saved])');
  };
  input.oninput = resetPreview;
  clear.onclick = () => {
    input.value = '';
    resetPreview();
    input.focus();
    status('Reply cleared.');
  };

  function addResult(item) {
    const row = document.createElement('li');
    let label = document.createElement('span');
    label.textContent = item.label;
    label.dir = 'auto';
    let field = null;
    if (item.fact) {
      // Facts can be corrected before saving.
      label = document.createElement('label');
      label.className = 'memory-fact-edit';
      const tag = document.createElement('small'); tag.textContent = item.category;
      field = document.createElement('input'); field.type = 'text'; field.maxLength = 200; field.value = item.text; field.dir = 'auto';
      field.setAttribute('aria-label', item.category + ' fact');
      label.append(tag, field);
    }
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
        const snapshot = await window.talby.memory({action:'transfer-save', line:item.line, profileId, ...(field ? {text:field.value.trim()} : {})});
        if (field) field.readOnly = true;
        if (snapshot?.facts) renderFacts(snapshot.facts);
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
        status('Nothing to import found. Copy the Talby prompt again, paste it into your assistant, and paste its whole reply here.');
        return;
      }
      for (const item of result.items) addResult(item);
      list.hidden = false;
      el('save-all').hidden = count < 2;
      const by = result.skippedBy || {}, notes = [];
      if (by.sensitive) notes.push(`${by.sensitive} private ${by.sensitive === 1 ? 'detail' : 'details'} left out`);
      if (by.duplicate) notes.push(`${by.duplicate} already known`);
      if (by.unsupported) notes.push(`${by.unsupported} ${by.unsupported === 1 ? 'line' : 'lines'} not understood`);
      status(`${count} ${count === 1 ? 'item' : 'items'} to review.${notes.length ? ' ' + notes.join(', ') + '.' : ''} Edit anything that’s wrong, then save what you want Talby to keep.`);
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
