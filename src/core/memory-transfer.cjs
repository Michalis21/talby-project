'use strict';

const exportPrompt = `I'm setting up Talby, my Windows assistant. Based only on preferences I have explicitly shared with you, prepare a small handoff. Include only known values. Use one plain-text line per entry in these formats:
Language | English or Greek
Answers | concise, balanced, or detailed
Routine | my own trigger phrase | Open Chrome and set a timer for 25 minutes
The routine above illustrates the format. Include a routine only if you know both my phrase and its actual steps. Supported steps are opening Chrome, Spotify, Calculator or Notepad and setting a timer in whole minutes. Separate steps with " and ". Keep my phrase in its original language and write step descriptions in English. Omit unknowns, private details, account identifiers, credentials, permissions and guesses. If nothing qualifies, say so.`;

const apps = new Map(['Chrome', 'Spotify', 'Calculator', 'Notepad'].map(app => [app.toLowerCase(), app]));

function parseLine(line) {
  if (typeof line !== 'string' || line.length > 500) return null;
  const [kind, value, actions, ...extra] = line.trim().replace(/^[-*]\s+/, '').split('|').map(part => part.trim());
  if (!value || extra.length) return null;
  if (actions === undefined) {
    if (/^language$/i.test(kind) && /^(english|greek)$/i.test(value))
      return {key:'language', value:/^greek$/i.test(value) ? 'el' : 'en', label:'Answer language · ' + value};
    if (/^answers$/i.test(kind) && /^(concise|balanced|detailed)$/i.test(value))
      return {key:'responseLength', value:value.toLowerCase(), label:'Answer length · ' + value};
    return null;
  }
  if (!/^routine$/i.test(kind) || value.length < 3 || value.length > 60 || /[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(value)) return null;
  const steps = actions.split(/\s+and\s+/i);
  if (steps.length > 6) return null;
  const commands = [];
  for (const step of steps) {
    const target = /^open (chrome|spotify|calculator|notepad)$/i.exec(step);
    const timer = /^set a timer for ([1-9]\d{0,2}) minutes?$/i.exec(step);
    if (target) commands.push('Open ' + apps.get(target[1].toLowerCase()));
    else if (timer) commands.push('Set a timer for ' + timer[1] + ' minutes');
    else return null;
  }
  return {name:value, commands:commands.join(' and '), label:value + ' → ' + commands.join(' → ')};
}

module.exports = {exportPrompt, parseLine};
