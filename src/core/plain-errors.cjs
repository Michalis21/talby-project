'use strict';
// Every problem Talby shows goes through here (CAT-A431), so a person never meets an error code, a file path from inside
// the computer, or a word that only means something to a programmer. Each line says what happened and one thing to do.
// The rules replace only the part they recognise: words already written for people pass through untouched.
const INSIDE='Talby hit a fault of its own. Try once more; if it happens again, say “Check Talby”.';
const UNREADABLE='gave an answer Talby couldn’t read, so it can’t tell whether that worked. Look before you try again.';
const DAMAGED='Part of Talby is missing or damaged. Install Talby again over this one; your chats and settings stay.';
const OFFLINE='Talby couldn’t reach the internet. Check the connection, then try again.';
const SPEECH='The speech files are incomplete. Download them again from Settings.';
const CODES={ENOSPC:'The disk is full. Free some space, then try again.',EACCES:'Windows didn’t allow Talby to use that file or folder.',EPERM:'Windows didn’t allow Talby to use that file or folder.',EROFS:'That place can be read but not changed.',
  EBUSY:'Another app is using that file. Close it there, then try again.',ENOENT:'That file or folder isn’t there any more. It may have been moved or renamed.',EEXIST:'Something with that name is already there.',ENOTEMPTY:'That folder isn’t empty.',EISDIR:'That is a folder, not a file.',ENOTDIR:'That is a file, not a folder.',
  EMFILE:'Too many files are open on this PC. Close an app, then try again.',ENAMETOOLONG:'That name is too long for Windows.',EIO:'The disk didn’t answer properly. Try again, and check the drive if it repeats.',ENOTFOUND:OFFLINE,EAI_AGAIN:OFFLINE,ENETUNREACH:OFFLINE,ENETDOWN:OFFLINE,EHOSTUNREACH:OFFLINE,
  ECONNREFUSED:'The other side didn’t answer. Try again in a moment.',ECONNRESET:'The connection dropped. Try again.',EPIPE:'The connection dropped. Try again.',ETIMEDOUT:'The other side took too long to answer. Try again in a moment.'};
const codes=Object.keys(CODES).join('|');
const RULES=[
  // Raw words from the computer: "ENOENT: no such file or directory, open 'C:\…'", "getaddrinfo ENOTFOUND host".
  [new RegExp(`(?:Error: )?(?:\\b(?:getaddrinfo|connect|read|write|spawn|open|mkdir|rename|unlink|stat) )?\\b(${codes})\\b(?::[^\\n'"]*(?:(['"])[^\\n]*\\2)?| [\\w.:\\[\\]-]+)?\\.?`,'g'),(_all,code)=>CODES[code]],
  [/\b(?:net::ERR_(?:INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NETWORK_CHANGED|ADDRESS_UNREACHABLE)|fetch failed|Failed to fetch|socket hang up)\b\.?/g,OFFLINE],
  [/(?:Uncaught )?(?:Type|Range|Reference|Syntax|Assertion|Internal)?Error: [^\n]*|Cannot read propert(?:y|ies) of [^\n]*|Cannot (?:set|destructure) propert[^\n]*|[\w.$]+(?:\([^)]*\))? is not (?:a function|defined|iterable|a constructor)[^\n]*|Unexpected (?:token|end of JSON|non-whitespace)[^\n]*|Maximum call stack[^\n]*|Object has been destroyed\.?|\[object \w+\]/g,INSIDE],
  // A damaged copy of Talby.
  [/[^.\n]*\b(?:integrity check failed|manifest is invalid|resources failed verification|helper is missing)\. Reinstall Talby\./g,DAMAGED],
  [/Invalid (?:Windows helper|browser resource) path\.|Unexpected browser extension identity\.|The Windows helper is incompatible\./g,DAMAGED],
  // The parts that work with Windows, a Mac and Chrome.
  [/The (Windows|Mac)(?: \w+)? helper (?:is unavailable|could not start|stopped)\./g,(_all,system)=>`The part of Talby that works with ${system==='Mac'?'this Mac':'Windows'} isn’t running. Try once more; if it stays this way, close Talby and open it again.`],
  [/(?:Windows b|B)rowser bridge (?:setup (?:timed out|failed)|is unavailable|could not start|returned invalid setup data)\.(?: Reconnect it from Access & extensions\.)?|Enable the local Chrome bridge first\./g,'Talby isn’t connected to Chrome. Open Access & extensions and connect it again.'],
  [/(Windows|Chrome|The browser|The Mac helper) returned (?:an )?invalid [^.\n]*\./g,(_all,who)=>`${who==='The Mac helper'?'The Mac':who} ${UNREADABLE}`],
  [/Talby (?:returned|received) an invalid [^.\n]*\./g,'Talby’s service sent something that couldn’t be read. Try again in a moment.'],
  [/The page snapshot changed before the action\. Read it again\./g,'The page changed before Talby could act, so nothing was done. Read the page again.'],
  [/Tab interaction permission or page snapshot changed\./g,'The page or its permission changed, so Talby stopped. Read the page again.'],
  [/\b(?:most recent browser|last page) snapshot\b/g,'last page Talby read'],
  [/The window identity changed while verifying the result\./g,'The window changed while Talby was checking it. Look before you try again.'],
  [/\bgeometry\b/g,'position'],
  // Setup.
  [/Speech installation verification timed out\./g,'Setting up speech took too long. Try again from Settings.'],
  [/(?:Invalid|Missing|Unsupported) speech (?:asset|download|library|installation|model)[^.\n]*\./g,SPEECH],
  [/Download verification failed\. Please retry\./g,'The download arrived damaged. Try it again.'],
  [/The local AI runtime could not be installed\./g,'The AI for this PC couldn’t be installed. Try again from Settings.'],
  [/\bon-device AI runtime\b/g,'on-device AI'],
  // What a person can put right.
  [/Invalid sign-in response\.(?: Return to Talby\.)?/g,'The sign-in didn’t finish. Start it again from Talby.'],
  [/Invalid web address\./g,'That web address isn’t complete.'],
  [/Division by zero is undefined\./g,'Dividing by zero has no answer.'],
  [/This workflow step was already dispatched\./g,'This step already started, so Talby won’t run it twice.'],
  [/Saved folder permissions are invalid\. Reconnect the folder\./g,'Talby lost its permission for that folder. Connect the folder again.'],
  [/Invalid result\b[^\n]*?(?:\.(?=\s|$)|$)/g,'Talby couldn’t confirm that, so it won’t say it worked. Look before you try again.'],
  // Anything else only a programmer would understand.
  [/Invalid(?: [^.\n]*)?(?:\.|$)|Source identity requires regular files\.|The workflow did not record its dispatch boundary\./g,INSIDE]
];
function plainError(value,fallback=INSIDE){
  let text=String(value&&typeof value==='object'?value.message??'':value??'').trim();
  if(!text||text==='undefined'||text==='null')return fallback;
  for(const [rule,words] of RULES)text=text.replace(rule,words);
  // The same advice twice in a row reads like a stutter.
  for(const line of [INSIDE,OFFLINE])while(text.includes(`${line} ${line}`))text=text.replace(`${line} ${line}`,line);
  return text;
}
module.exports={plainError,INSIDE,OFFLINE,CODES};
