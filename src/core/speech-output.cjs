'use strict';
// Talby speaking out loud: "Read that aloud", "Speak slower", "Use a different voice".
// Speech uses the voices installed in Windows (through Chromium's speech synthesis in
// Talby's own window). Nothing is sent anywhere. Talby reads only when asked, or after a
// voice request when "Read answers aloud" is turned on.

const OPS=Object.freeze(['read','selection','stop','rate','voice','voices','auto']);
const RATE=Object.freeze({min:0.5,max:2,step:0.25,normal:1});
const FEMALE=/\b(zira|hazel|susan|heera|aria|jenny|eva|catherine|linda|helena|hedda|katja|julie|hortense|elsa|sabina|paulina|ayumi|haruka|huihui|yaoyao|irina|heami|maria|sonia|libby|clara|natasha|emma|michelle|ana|elena|female|γυναικ)/i;
const MALE=/\b(david|mark|george|ravi|guy|stefanos|james|richard|sean|stefan|paul|pablo|raul|claude|cosimo|ichiro|kangkang|pavel|ryan|thomas|daniel|male|ανδρ)/i;
const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ');

function parseSpeechCommand(text){
  const s=fold(text);let m;
  if(/^(?:please )?(?:read|say|speak) (?:that|it|this|the (?:last )?(?:answer|reply|response)|your (?:last )?(?:answer|reply)) (?:out loud|aloud|to me|again out loud)$|^(?:read (?:it )?(?:out loud|aloud)|read me (?:that|the answer|your answer))$|^(?:διαβασε|πες) (?:μου )?(?:το|την απαντηση)?(?: μου)? ?(?:δυνατα|φωναχτα)$|^διαβασε μου την απαντηση$|^(?:please )?(?:read|say) (?:that|it)(?: again)?(?: please)?$|^(?:read|say) (?:that|it) (?:back|back to me)$|^διαβασε (?:μου )?(?:το|αυτο|αυτο που ειπες)(?: ξανα)?$/.test(s))return {type:'speak',op:'read'};
  if(/^(?:please )?(?:read|say) (?:it|that|the rest|more|everything|all of it) ?(?:all|out|aloud|in full)?$|^(?:please )?(?:keep|continue) reading$|^(?:read|tell) me (?:the )?(?:rest|more)$|^(?:please )?read (?:the )?(?:whole|full|entire) (?:thing|answer|reply)$/.test(s)&&/all|rest|more|everything|full|whole|entire|keep|continue/.test(s))return {type:'speak',op:'read'};
  // "Read the selected text aloud": the text highlighted in the app the person is using.
  if(/^(?:please )?(?:read|say|speak) (?:out |aloud )?(?:the |my |this |that )?(?:selected|highlighted|marked) (?:text|words|paragraph|part|bit|lines?)(?: (?:out loud|aloud|to me))?$|^(?:please )?read (?:out |aloud )?(?:my |the |this )?(?:selection|highlight)(?: (?:out loud|aloud|to me))?$|^(?:please )?read (?:out loud |aloud )?what i(?:'ve| have)? (?:selected|highlighted)(?: (?:out loud|aloud|to me))?$|^(?:please )?read (?:out |aloud )?(?:this|the) (?:page|article|email|paragraph)(?: (?:out loud|aloud|to me))?$|^διαβασε (?:μου )?(?:δυνατα )?(?:το |τα )?(?:επιλεγμενο|επιλεγμενα|επισημασμενο)(?: κειμενο)?(?: δυνατα)?$/.test(s))return {type:'speak',op:'selection'};
  if(/^(?:stop|quit|stop the) (?:talking|reading|speaking)(?: (?:out loud|aloud))?$|^(?:be quiet|shush|hush|silence|shut up|quiet|quiet down|be silent|that.s enough)$|^σταματα να (?:μιλας|διαβαζεις)$|^(?:σωπα|σκασε|ησυχια)$/.test(s))return {type:'speak',op:'stop'};
  if(/^(?:speak|talk|read)(?: a bit| a little)? (slower|more slowly|faster|quicker|more quickly)$|^(?:μιλα|διαβαζε)(?: λιγο)? πιο (αργα|γρηγορα)$/.test(s)){const slower=/slow|αργα/.test(s);return {type:'speak',op:'rate',change:slower?'slower':'faster'};}
  if((m=/^(?:set|change)(?: the| your)? (?:speaking|speech|reading|voice) (?:speed|rate) to (\d(?:\.\d{1,2})?)(?:x| times)?$/.exec(s))||(m=/^(?:ορισε|αλλαξε) (?:την )?ταχυτητα (?:ομιλιας|φωνης) (?:σε|στο) (\d(?:[.,]\d{1,2})?)$/.exec(s))){const v=Number(m[1].replace(',','.'));return {type:'speak',op:'rate',value:v};}
  if(/^(?:speak|talk)(?: at)? (?:normal|regular|the normal) speed$|^(?:reset|normal) (?:speaking|speech) speed$|^μιλα κανονικα$/.test(s))return {type:'speak',op:'rate',value:RATE.normal};
  if(/^(?:list|show|what are)(?: me)?(?: the| your| my)? (?:available )?voices(?: (?:can you use|are there|are installed))?$|^(?:ποιες|δειξε μου τις) φωνες(?: εχεις)?$/.test(s))return {type:'speak',op:'voices'};
  // "Use a natural voice", "Can you sound more human?" and the way back (CAT-A361).
  if(/^(?:please )?(?:(?:can|could) you )?(?:(?:use|get|download|install|switch to|change to|try|give yourself)(?: a| the| your| an)?(?: more)? (?:natural|human|realistic|better|nicer|warmer|good|real|lifelike)(?: sounding)? voice|(?:sound|speak|talk)(?: a bit| a little)? (?:more (?:natural(?:ly)?|human|like a (?:human|person|real person))|less (?:robotic|like a robot)|like a (?:human|person|real person)))(?: please)?$/.test(s))return {type:'speak',op:'voice',natural:true};
  if(/^(?:please )?(?:use|switch (?:back )?to|go back to|change (?:back )?to)(?: the| a| your)? (?:windows|system|old|original|default|normal) voice$/.test(s))return {type:'speak',op:'voice',system:true};
  if((m=/^(?:use|switch to|change to)(?: a| the)? (female|woman's|womans|male|man's|mans) voice$|^(?:βαλε|χρησιμοποιησε) (γυναικεια|ανδρικη) φωνη$/.exec(s)))return {type:'speak',op:'voice',gender:/fem|woman|γυναικ/.test(m[1])?'female':'male'};
  if(/^(?:change|switch)(?: your| the)? voice$|^(?:use|try)(?: a)? (?:different|another|new) voice$|^(?:αλλαξε|βαλε αλλη) φωνη$|^αλλαξε τη φωνη σου$/.test(s))return {type:'speak',op:'voice',next:true};
  if((m=/^(?:use|switch to|change (?:your |the )?voice to)(?: the)? (?:voice )?([a-z][a-z0-9 ()-]{1,40}?)(?: voice)?$/.exec(s))&&!/^(?:chrome|spotify|word|excel|outlook|a |the )/.test(m[1])&&/voice/.test(s))return {type:'speak',op:'voice',name:m[1]};
  if(/^(?:always |please )?(?:read|speak) (?:your |the |all |my )?(?:answers|replies) (?:out loud|aloud)$|^(?:turn on|enable) (?:read(?:ing)? (?:answers )?aloud|spoken (?:answers|replies))$|^unmute your(?:self| voice)$|^διαβαζε (?:μου )?(?:τις απαντησεις )?δυνατα$/.test(s))return {type:'speak',op:'auto',enabled:true};
  if(/^(?:stop (?:reading|speaking)|don't read|do not read) (?:your |the |my )?(?:answers|replies)(?: (?:out loud|aloud))?$|^(?:turn off|disable) (?:read(?:ing)? (?:answers )?aloud|spoken (?:answers|replies))$|^mute your(?:self| voice)$|^μη(?:ν)? διαβαζεις (?:τις απαντησεις )?δυνατα$/.test(s))return {type:'speak',op:'auto',enabled:false};
  return null;
}
function validateSpeechStep(step){
  if(!step||step.type!=='speak'||!OPS.includes(step.op))throw new Error('Unsupported speech request.');
  const out={type:'speak',op:step.op};
  const allowed={read:['pace'],selection:[],stop:[],voices:[],rate:['change','value'],voice:['gender','next','name','natural','system'],auto:['enabled']}[step.op];
  if(Object.keys(step).some(k=>!['type','op',...allowed].includes(k)))throw new Error('Invalid speech request.');
  if(step.pace!==undefined){if(!['slower','faster'].includes(step.pace))throw new Error('Choose slower or faster.');out.pace=step.pace;}
  if(step.op==='rate'){
    if(step.change!==undefined){if(!['slower','faster'].includes(step.change)||step.value!==undefined)throw new Error('Choose slower or faster.');out.change=step.change;}
    else{if(typeof step.value!=='number'||!(step.value>=RATE.min&&step.value<=RATE.max))throw new Error('Choose a speed from 0.5 to 2.');out.value=Math.round(step.value*100)/100;}
  }
  if(step.op==='voice'){
    const set=['gender','next','name','natural','system'].filter(k=>step[k]!==undefined);if(set.length!==1)throw new Error('Choose one voice option.');
    if(step.gender!==undefined){if(!['female','male'].includes(step.gender))throw new Error('Choose a female or male voice.');out.gender=step.gender;}
    for(const k of ['natural','system'])if(step[k]!==undefined){if(step[k]!==true)throw new Error('Invalid speech request.');out[k]=true;}
    if(step.next!==undefined){if(step.next!==true)throw new Error('Invalid speech request.');out.next=true;}
    if(step.name!==undefined){if(typeof step.name!=='string'||!step.name.trim()||step.name.length>60)throw new Error('Name the voice.');out.name=step.name.trim();}
  }
  if(step.op==='auto'){if(typeof step.enabled!=='boolean')throw new Error('Choose on or off.');out.enabled=step.enabled;}
  return out;
}

// Markdown and links read badly; keep the words.
// Spoken-form clean-up (CAT-A335, Smart Speech): symbols and abbreviations a voice would stumble on become words,
// each list item and heading becomes its own sentence so the voice pauses, and file paths are named rather than spelled.
// English only; Greek text is left to the voice. The screen text is never changed.
const UNITS={'m²':'square meters','km²':'square kilometers','m³':'cubic meters','°C':'degrees Celsius','°F':'degrees Fahrenheit','°':'degrees','MB/s':'megabytes per second','GB/s':'gigabytes per second','Mbps':'megabits per second','km/h':'kilometers per hour','mph':'miles per hour'};
// Short units as they are said: “12 min” is twelve minutes, “1 GB” one gigabyte.
const SHORT={min:'minute',mins:'minute',hr:'hour',hrs:'hour',h:'hour',sec:'second',secs:'second',s:'second',ms:'millisecond',km:'kilometer',cm:'centimeter',mm:'millimeter',kg:'kilogram',lb:'pound',lbs:'pound',KB:'kilobyte',MB:'megabyte',GB:'gigabyte',TB:'terabyte'};
const TITLES={Mr:'Mister',Mrs:'Missus',Ms:'Miz',Dr:'Doctor',Prof:'Professor'};
function spokenForm(t){
  if(languageOf(t)!=='en')return t;
  t=t.replace(/\b[A-Za-z]:\\(?:[^\s\\]+\\)*[^\s\\]+/g,'a file path').replace(/(^|\s)(?:\/[\w.-]+){2,}/g,'$1a file path');
  t=t.replace(/(\d)\s?(m²|km²|m³|°C|°F|MB\/s|GB\/s|Mbps|km\/h|mph)(?![\w])/g,(_,n,u)=>n+' '+UNITS[u]).replace(/°(?=\W|$)/g,' degrees');
  t=t.replace(/(?<![\w.,:])(\d[\d,]*(?:\.\d+)?)\s?(mins?|hrs?|h|secs?|(?<=\s)s|ms|km|cm|mm|kg|lbs?|KB|MB|GB|TB)(?![\w²³/])/g,(_,n,u)=>n+' '+SHORT[u]+(n==='1'?'':'s'));
  t=t.replace(/([€$£])\s?(\d[\d,]*(?:\.\d+)?)/g,(_,c,n)=>n+' '+({'€':'euros','$':'dollars','£':'pounds'})[c]).replace(/(\d(?:\.\d+)?)\s?%/g,'$1 percent');
  t=t.replace(/\be\.g\.,?/gi,'for example,').replace(/\bi\.e\.,?/gi,'that is,').replace(/\bvs\.?(?=\s)/gi,'versus').replace(/\betc\./gi,'and so on').replace(/\bapprox\./gi,'about').replace(/\s&\s/g,' and ');
  // Titles and times end in a dot that doesn't end the sentence, so a voice would pause in the middle of a name (CAT-A366).
  t=t.replace(/\b(?:(Mr)(?=[A-Z][a-z])|(Mr|Mrs|Ms|Dr|Prof)(?:\.\s?|\s)(?=[A-Z][a-z]))/g,(_,a,b)=>TITLES[a||b]+' ').replace(/\b([aApP])\.\s?[mM]\.(?=\s+[a-z(]|[,;:!?)])/g,(_,h)=>h.toUpperCase()+'M').replace(/\b([ap])\.\s?m\./gi,(_,h)=>h.toUpperCase()+'M.').replace(/\bNo\.\s?(?=\d)/g,'number ');
  t=t.replace(/\s[—–]\s/g,', ').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu,'');
  return t.replace(/ {2,}/g,' ').trim();
}
function speakableText(text,max=4000){
  let t=String(text||'').replace(/```[\s\S]*?```/g,' (code omitted) ').replace(/`([^`]+)`/g,'$1').replace(/!\[[^\]]*\]\([^)]*\)/g,'').replace(/\[([^\]]+)\]\((?:[^)]+)\)/g,'$1')
    .replace(/https?:\/\/\S+/g,'a link').replace(/^\s{0,3}#{1,6}\s+(.*?)[ \t]*$/gm,(_,h)=>/[.!?:]$/.test(h)?h:h+'.').replace(/^\s*(?:[-*•]|\d+[.)])\s+(.*?)[ \t]*$/gm,(_,i)=>/[.!?;:,]$/.test(i)?i:i+'.').replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g,'$1').replace(/\|/g,', ').replace(/[ \t]+/g,' ').replace(/\n{2,}/g,'\n').trim();
  t=spokenForm(t);
  if(t.length>max){const cut=t.lastIndexOf('. ',max);t=t.slice(0,cut>max*0.6?cut+1:max)+' … The rest is on screen.';}
  return t;
}
// Smart Speech (CAT-A340): a spoken reply to a spoken request is the short version. Short answers are read whole; a long one is
// read as its first sentences with a pointer to the rest on screen, and "read it all" reads everything. Numbers are never cut mid-sentence.
const BRIEF_MAX=300,BRIEF_ENOUGH=140;
// Whole sentences. "3.5" and "example.com" don't end one, and no word is ever dropped.
const sentencesOf=text=>(String(text).replace(/\s+/g,' ').match(/\S.*?[.!?]+["'’”)]*(?=\s|$)|\S.*$/g)||[]).map(s=>s.trim());
// The question is still in the ear, so a sum is answered with the number alone, as a person would: “It’s 30.” It starts
// about half a second sooner. The screen keeps the whole line, so a misheard number is still easy to spot.
const SUM=/^(?=.*\d)(?:√ ?)?[\d.,%\s+−–×÷*\/^()-]+(?: ?(?:of|off|split) [\d.,]+(?: ways)?| split \d+ ways)?(?: is|\s=|\s(≈)) (-?[\d.,]+)(?: each)?(?: \(you save [\d.,]+\))?\.?$/;
const CONVERTED=/^-?[\d.,]+ ?[\p{L}°²³/ ]{1,24} = (-?[\d.,]+) ?([\p{L}°²³/ ]{1,24})\.?$/u;
function sumOnly(text){
  const unit=CONVERTED.exec(text);if(unit){const long=/\.\d{3,}$/.test(unit[1]),v=Number(unit[1].replace(/,/g,'')),n=long?String(Math.abs(v)<.1?Number(v.toPrecision(2)):Math.round(v*100)/100):unit[1];return `It’s ${long?'about ':''}${n} ${unit[2].trim()}.`;}
  const m=SUM.exec(text);if(!m)return null;let n=m[2].replace(/[.,]+$/,'');
  if(m[1]&&/\.\d{4,}$/.test(n))n=String(Math.round(Number(n.replace(/,/g,''))*1000)/1000);return `It’s ${m[1]?'about ':''}${n}${/ each\b/.test(text)?' each':''}.`;}
function briefSpeech(text){
  const sum=sumOnly(String(text||'').trim());if(sum)return {text:speakableText(sum),cut:false};
  // How it was checked belongs on the screen, not in the ear.
  const t=speakableText(String(text||'').replace(/(?<=[.!]) (?:Windows|Talby) confirmed [^.]{1,60}\.(?=\s|$)/g,''));if(t.length<=BRIEF_MAX)return {text:t,cut:false};
  let out='';for(const sent of sentencesOf(t)){if(out&&out.length+1+sent.length>BRIEF_MAX)break;out+=(out?' ':'')+sent;if(out.length>=BRIEF_ENOUGH)break;}
  out=out.trim()||t.slice(0,BRIEF_MAX);
  return {text:out+' That’s the short version. Say “read it all” for the rest.',cut:true};
}
const languageOf=text=>{const letters=String(text).match(/\p{L}/gu)||[];const greek=letters.filter(c=>/\p{Script=Greek}/u.test(c)).length;return greek>letters.length*0.3?'el':'en';};
const genderOf=voice=>typeof voice==='object'&&voice?voice.gender||genderOf(voice.name):FEMALE.test(voice)?'female':MALE.test(voice)?'male':null;
// voices: [{name, lang}] as the speech engine lists them.
function pickVoice(voices,{lang,preferred}){
  const fits=voices.filter(v=>String(v.lang||'').toLowerCase().startsWith(lang));
  return fits.find(v=>v.name===preferred)||fits.find(v=>v.default)||fits[0]||null;
}
function nextRate(current,change){const r=Number.isFinite(current)?current:RATE.normal;const n=change==='slower'?r-RATE.step:r+RATE.step;return Math.min(RATE.max,Math.max(RATE.min,Math.round(n*100)/100));}
const LANG_NAME={el:'Greek',en:'English'};

// engine: {voices():Promise<[{name,lang,default}]>, speak({text,voice,rate,lang}):Promise<{started:boolean}>, stop():Promise<boolean>}
// settings: {speechRate, speechVoice, readAloud}; save(patch) stores settings and reads them back.
async function runSpeech(action,{engine,settings={},save,lastAnswer,readSelection}){
  const a=validateSpeechStep(action);
  const local=(message,extra={})=>({message,kind:'speech',evidence:{state:'verified',method:'local-state'},...extra});
  if(a.op==='rate'){
    const before=settings.speechRate,value=a.value??nextRate(before,a.change);const stored=await save({speechRate:value});
    if(stored.speechRate!==value)throw new Error('The new speed could not be saved.');
    const word=value===RATE.normal?'normal speed':value<RATE.normal?`${value}× (slower)`:`${value}× (faster)`;
    return local(a.change&&value===before?`Talby is already at the ${a.change==='slower'?'slowest':'fastest'} speed (${value}×).`:`Speaking speed set to ${word}.`);
  }
  if(a.op==='auto'){
    const stored=await save({readAloud:a.enabled});if(stored.readAloud!==a.enabled)throw new Error('The setting could not be saved.');
    return local(a.enabled?'Talby will read its answers aloud after you speak to it. Say “Stop reading answers aloud” to turn this off.':'Talby won’t read answers aloud any more. Say “Read that aloud” whenever you want to hear one.');
  }
  if(a.op==='stop'){const was=await engine.stop();return local(was?'Stopped reading.':'Talby wasn’t reading anything.');}
  const voices=(await engine.voices()).filter(v=>v&&typeof v.name==='string').slice(0,200);
  if(!voices.length)throw Object.assign(new Error('No speech voices are installed in Windows. Add one in Settings > Time & language > Speech.'),{notStarted:true});
  if(a.op==='voices'){
    const byLang=l=>voices.filter(v=>String(v.lang).toLowerCase().startsWith(l)).map(v=>v.name.replace(/^Microsoft /,'').replace(/ - .*$/,'')+(v.name===settings.speechVoice?' (in use)':''));
    const en=byLang('en'),el=byLang('el');
    return local(`English voices: ${en.join(', ')||'none'}.\nGreek voices: ${el.join(', ')||'none installed (add one in Settings > Time & language > Speech)'}.`);
  }
  if(a.op==='voice'){
    const lang=languageOf(lastAnswer||'')==='el'&&voices.some(v=>/^el/i.test(v.lang))?'el':'en';
    const pool=voices.filter(v=>String(v.lang).toLowerCase().startsWith(lang));
    let chosen=null;
    if(a.natural){
      chosen=voices.find(v=>v.natural&&v.name===settings.speechVoice)||voices.find(v=>v.natural)||null;
      if(!chosen){
        if(typeof engine.getNatural!=='function')throw Object.assign(new Error('The natural voice needs Talby for Windows.'),{notStarted:true});
        const {megabytes,already}=engine.getNatural();
        return local(already?'The natural voice is still downloading. Talby switches to it as soon as it’s ready.':`Downloading a natural voice (${megabytes} MB, once). It runs on this PC and nothing you hear is sent anywhere. Talby switches to it when it’s ready.`);
      }
    }
    else if(a.system){chosen=pool.find(v=>!v.natural&&v.default)||pool.find(v=>!v.natural)||null;if(!chosen)throw Object.assign(new Error(`No ${LANG_NAME[lang]} Windows voice is installed. Add one in Settings > Time & language > Speech.`),{notStarted:true});}
    else if(a.name){const want=fold(a.name);chosen=voices.find(v=>fold(v.name).includes(want))||null;if(!chosen)throw Object.assign(new Error(`There’s no voice called “${a.name}”. Say “List voices” to hear the choices.`),{notStarted:true});}
    else if(a.gender){chosen=pool.find(v=>genderOf(v)===a.gender&&v.name!==settings.speechVoice)||pool.find(v=>genderOf(v)===a.gender)||null;if(!chosen)throw Object.assign(new Error(`No ${a.gender} ${LANG_NAME[lang]} voice is installed. Say “List voices” to hear the choices.`),{notStarted:true});}
    else{const i=pool.findIndex(v=>v.name===settings.speechVoice);chosen=pool[(i+1)%pool.length]||null;if(!chosen||pool.length<2&&chosen.name===settings.speechVoice)throw Object.assign(new Error(`Only one ${LANG_NAME[lang]} voice is installed. You can add more in Settings > Time & language > Speech.`),{notStarted:true});}
    const stored=await save({speechVoice:chosen.name});if(stored.speechVoice!==chosen.name)throw new Error('The voice could not be saved.');
    const sample=String(chosen.lang).toLowerCase().startsWith('el')?'Γεια σας, αυτή είναι η νέα μου φωνή.':'Hi, this is my new voice.';
    const said=await engine.speak({text:sample,voice:chosen.name,rate:settings.speechRate||RATE.normal,lang:chosen.lang}).catch(()=>({started:false}));
    return local(`Voice changed to ${chosen.name.replace(/^Microsoft /,'').replace(/ - .*$/,'')}.${said.started?'':' (The sample couldn’t be played.)'}`);
  }
  // read, or read the selection in the app the person is using
  const selection=a.op==='selection';
  if(selection&&typeof readSelection!=='function')throw Object.assign(new Error('Reading selected text needs Talby on 64-bit Windows.'),{notStarted:true});
  // “Say it slower”: the same words once more at another pace. The saved speed stays as it is (CAT-A394).
  const text=a.pace?briefSpeech(lastAnswer).text:speakableText(selection?await readSelection():lastAnswer);
  const base=settings.speechRate||RATE.normal,rate=a.pace?require('./say-again.cjs').pacedRate(base,a.pace):base;
  if(!text)throw Object.assign(new Error(selection?'Nothing is selected. Highlight the text in the app you’re using (Ctrl+A selects a whole page), then ask again.':'There’s no answer to read yet.'),{notStarted:true});
  const lang=languageOf(text),voice=pickVoice(voices,{lang,preferred:settings.speechVoice});
  if(!voice)throw Object.assign(new Error(`No ${LANG_NAME[lang]} voice is installed in Windows, so Talby can’t read this aloud. Add one in Settings > Time & language > Speech.`),{notStarted:true});
  const r=await engine.speak({text,voice:voice.name,rate,lang:voice.lang});
  if(!r?.started)throw Object.assign(new Error('Windows didn’t start speaking. Check that your speakers are on and try again.'),{notStarted:true});
  if(a.pace)return {message:`${lastAnswer.length>400?'Saying it again':'“'+lastAnswer.replace(/\s+/g,' ').trim()+'”'}${lastAnswer.length>400?',':' Said'} ${a.pace}. Say “Speak ${a.pace}” to keep it that way.`,kind:'speech',evidence:{state:'verified',method:'speech-started'}};
  return {message:`Reading ${selection?`your selection (${text.split(/\s+/).length.toLocaleString('en-US')} words)`:'the last answer'} aloud with ${voice.name.replace(/^Microsoft /,'').replace(/ - .*$/,'')}. Say “Stop talking” to stop.`,kind:'speech',evidence:{state:'verified',method:'speech-started'}};
}

module.exports={briefSpeech,sentencesOf,BRIEF_ENOUGH,OPS,RATE,parseSpeechCommand,validateSpeechStep,speakableText,languageOf,pickVoice,nextRate,genderOf,runSpeech};
