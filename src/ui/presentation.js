'use strict';

window.TalbyPresentation = (() => {
  const fields = [
    ['appearance', 'Appearance', [['system','Follow Windows'],['light','Light'],['night','Night']]],
    ['textSize', 'Text size', [['standard','Standard'],['large','Large'],['extra-large','Extra large']]],
    ['lineSpacing', 'Conversation spacing', [['standard','Standard'],['relaxed','Relaxed']]],
    ['contrast', 'Contrast', [['system','Standard'],['strong','Stronger contrast']]],
    ['surfaces', 'Window surfaces', [['layered','Translucent'],['opaque','Opaque']]],
    ['mascot', 'Turtle reactions', [['reactive','Reactive'],['seasonal','Reactive, with a seasonal shell'],['still','Still']]],
    ['reduceMotion', 'Motion', [['system','Follow Windows'],['reduce','Reduce motion']]]
  ];

  function apply(settings, target = document.documentElement) {
    for (const [key, , options] of fields) {
      if (key === 'reduceMotion') continue;
      const selected = settings?.[key];
      const value = options.some(([option]) => option === selected) ? selected : options[0][0];
      if (target.dataset[key] !== value) target.dataset[key] = value;
    }
  }

  function open(settings, returnTo) {
    openModal('Display & accessibility', `
      <p class="dialog-copy" id="presentation-help">Preview your choices here. Saved preferences apply on this device.</p>
      <form class="settings-form" id="presentation-form" aria-describedby="presentation-help">
        <div class="presentation-fields">${fields.map(([key,label,options]) =>
          `<label class="field">${label}<select name="${key}">${options.map(([value,text]) =>
            `<option value="${value}">${text}</option>`).join('')}</select></label>`).join('')}</div>
        <div class="presentation-preview" id="presentation-preview" aria-label="Text and contrast preview">
          <strong>Preview</strong><p>Your 25-minute focus timer is ready.</p>
        </div>
        <p class="inline-error" role="alert" id="presentation-error"></p>
        <div class="dialog-actions">
          <button type="button" class="text-button" id="presentation-reset">Use defaults</button>
          <button type="submit" class="primary-button">Save display preferences</button>
        </div>
      </form>`);
    const form = document.getElementById('presentation-form');
    const preview = document.getElementById('presentation-preview');
    const error = document.getElementById('presentation-error');
    const save = form.querySelector('[type=submit]');
    const reset = document.getElementById('presentation-reset');
    for (const [key,,options] of fields) {
      const value = key === 'reduceMotion' ? settings.reduceMotion === true ? 'reduce' : 'system' : settings[key];
      form.elements[key].value = options.some(([option]) => option === value) ? value : options[0][0];
    }
    const values = () => Object.fromEntries(fields.map(([key]) => [key,
      key === 'reduceMotion' ? form.elements[key].value === 'reduce' : form.elements[key].value]));
    form.onchange = () => { apply(values(), preview); error.textContent = ''; };
    reset.onclick = () => {
      for (const [key,,options] of fields) form.elements[key].value = options[0][0];
      form.onchange();
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (save.disabled) return;
      const preferences = values();
      form.setAttribute('aria-busy','true');
      form.querySelectorAll('button,select').forEach(control => { control.disabled = true; });
      save.textContent = 'Saving…';
      error.textContent = '';
      try {
        await window.talby.settings({presentation:preferences});
        if (ownsModal(form)) {
          if (returnTo?.isConnected) {
            closeModal();
            returnTo.focus();
          } else {
            settingsModal();
            document.getElementById('settings-presentation')?.focus();
          }
        }
        toast('Display preferences saved.');
      } catch (failure) {
        if (ownsModal(form)) error.textContent = failure.message;
      } finally {
        form.removeAttribute('aria-busy');
        form.querySelectorAll('button,select').forEach(control => { control.disabled = false; });
        save.textContent = 'Save display preferences';
        if (ownsModal(form) && error.textContent) save.focus();
      }
    };
    apply(values(), preview);
  }

  return {apply, open};
})();
