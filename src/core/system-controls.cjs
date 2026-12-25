'use strict';
const {rx}=require('./rx.cjs');
// Quick computer controls (volume, mute, brightness, battery, lock, settings pages)
// and the typing half of dictation. Everything goes through TalbySystemHost.exe, a
// small helper that reads each value back so Talby only reports what Windows confirms.
const path=require('node:path'),fs=require('node:fs/promises'),crypto=require('node:crypto');
const {HelperServer}=require('./helper-server.cjs');
const {spawn}=require('node:child_process');

const CONTROLS=Object.freeze(['volume-set','volume-up','volume-down','mute','unmute','sound-check','app-volume','sound-device','state','brightness-set','brightness-up','brightness-down','battery','disk','dark-mode','memory','windows-version','ip','computer-name','uptime','cpu','internet','health','architecture','mac','gpu','battery-health','screen','username','caps-lock','tweak','check','screen-off','lock','wifi-settings','bluetooth-settings','nightlight-settings','keyboard','settings','keep-awake']);
const SETTINGS=Object.freeze({'wifi-settings':['ms-settings:network-wifi','Wi-Fi'],'bluetooth-settings':['ms-settings:bluetooth','Bluetooth'],'nightlight-settings':['ms-settings:nightlight','Night light']});
const DEFAULT_STEP=10;
// Keyboard languages Talby can switch to. Windows only switches to layouts that are
// already installed; the helper checks and says how to add one if it isn't.
const KEYBOARDS=Object.freeze({greek:['00000408','Greek'],english:['00000409','English (US)'],'english-uk':['00000809','English (UK)'],german:['00000407','German'],french:['0000040C','French'],spanish:['0000040A','Spanish'],italian:['00000410','Italian']});
const KEYBOARD_WORDS=Object.freeze({greek:'greek',ελληνικα:'greek',english:'english','us english':'english','american english':'english',αγγλικα:'english','british english':'english-uk','uk english':'english-uk',german:'german',γερμανικα:'german',french:'french',γαλλικα:'french',spanish:'spanish',ισπανικα:'spanish',italian:'italian',ιταλικα:'italian'});
// Windows Settings pages Talby may open. Opening a page changes nothing by itself.
const PAGES=Object.freeze({home:['ms-settings:','Settings'],background:['ms-settings:personalization-background','Background'],airplane:['ms-settings:network-airplanemode','Airplane mode'],display:['ms-settings:display','Display'],sound:['ms-settings:sound','Sound'],network:['ms-settings:network','Network & internet'],power:['ms-settings:powersleep','Power'],update:['ms-settings:windowsupdate','Windows Update'],apps:['ms-settings:appsfeatures','Installed apps'],'default-apps':['ms-settings:defaultapps','Default apps'],notifications:['ms-settings:notifications','Notifications'],privacy:['ms-settings:privacy','Privacy & security'],microphone:['ms-settings:privacy-microphone','Microphone privacy'],camera:['ms-settings:privacy-webcam','Camera privacy'],language:['ms-settings:regionlanguage','Language & region'],keyboard:['ms-settings:keyboard','Keyboard'],time:['ms-settings:dateandtime','Date & time'],storage:['ms-settings:storagesense','Storage'],personalization:['ms-settings:personalization','Personalization'],background:['ms-settings:personalization-background','Background'],colors:['ms-settings:colors','Colors and dark mode'],mouse:['ms-settings:mousetouchpad','Mouse'],printers:['ms-settings:printers','Printers & scanners'],accounts:['ms-settings:yourinfo','Accounts'],'text-size':['ms-settings:easeofaccess-display','Text size'],about:['ms-settings:about','About this PC'],startup:['ms-settings:startupapps','Startup apps'],hotspot:['ms-settings:network-mobilehotspot','Mobile hotspot'],'hidden-files':['ms-settings:developers','File Explorer options'],uninstall:['ms-settings:appsfeatures','Installed apps'],'temp-files':['ms-settings:storagesense','Storage'],'battery-saver':['ms-settings:batterysaver','Power & battery'],'battery-use':['ms-settings:batterysaver-usagedetails','Battery usage'],'pointer':['ms-settings:easeofaccess-mousepointer','Mouse pointer and touch'],'magnifier':['ms-settings:easeofaccess-magnifier','Magnifier'],'captions':['ms-settings:easeofaccess-closedcaptioning','Captions'],'sticky-keys':['ms-settings:easeofaccess-keyboard','Keyboard accessibility'],'visual-effects':['ms-settings:easeofaccess-visualeffects','Visual effects'],'narrator':['ms-settings:easeofaccess-narrator','Narrator'],'contrast':['ms-settings:easeofaccess-highcontrast','Contrast themes'],'display-advanced':['ms-settings:display-advanced','Advanced display'],'hdr':['ms-settings:display-hdr','HDR'],'sound-output':['ms-settings:sound','Sound'],'driver-updates':['ms-settings:windowsupdate-optionalupdates','Optional updates'],'wifi-networks':['ms-settings:network-wifisettings','Wi-Fi'],'network-reset':['ms-settings:network-advancedsettings','Advanced network settings'],'security':['ms-settings:windowsdefender','Windows Security'],'sign-in':['ms-settings:signinoptions','Sign-in options'],'other-users':['ms-settings:otherusers','Other users'],'clipboard':['ms-settings:clipboard','Clipboard'],'backup':['ms-settings:backup','Windows Backup'],'game-bar':['ms-settings:gaming-gamebar','Game Bar'],'screen-record':['ms-screenclip://capture/video?enabledModes=RecordAllModes&auto-save&user-agent=Talby','Snipping Tool screen recorder']});
const PAGE_WORDS=[[/^(?:windows )?settings$|^(?:control panel)$|^ρυθμισεις(?: (?:των )?windows| υπολογιστη)?$/,'home'],[/^(?:display|screen|monitor|resolution)(?: settings)?$|^(?:ρυθμισεις )?οθονης$/,'display'],[/^(?:sound|audio|speaker|speakers)(?: settings)?$|^(?:ρυθμισεις )?ηχου$/,'sound'],[/^(?:network|internet)(?: settings)?$|^(?:ρυθμισεις )?δικτυου$/,'network'],[/^(?:power|sleep|power and sleep|battery saver)(?: settings)?$|^(?:ρυθμισεις )?(?:ενεργειας|μπαταριας)$/,'power'],[/^(?:windows )?updates?(?: settings)?$|^(?:ρυθμισεις )?ενημερωσεων$/,'update'],[/^(?:installed )?(?:apps|programs)(?: settings)?$|^(?:ρυθμισεις )?εφαρμογων$/,'apps'],[/^default apps(?: settings)?$|^προεπιλεγμενες εφαρμογες$/,'default-apps'],[/^notifications?(?: settings)?$|^(?:ρυθμισεις )?ειδοποιησεων$/,'notifications'],[/^privacy(?: and security)?(?: settings)?$|^(?:ρυθμισεις )?απορρητου$/,'privacy'],[/^(?:microphone|mic) (?:privacy|permissions?|settings)$/,'microphone'],[/^(?:camera|webcam) (?:privacy|permissions?|settings)$/,'camera'],[/^(?:language|region|language and region)(?: settings)?$|^(?:ρυθμισεις )?γλωσσας$/,'language'],[/^keyboard settings$|^ρυθμισεις πληκτρολογιου$/,'keyboard'],[/^(?:date and time|time|clock)(?: settings)?$|^(?:ρυθμισεις )?(?:ωρας|ημερομηνιας και ωρας)$/,'time'],[/^(?:storage|disk space|disk)(?: settings)?$|^(?:ρυθμισεις )?αποθηκευσης$/,'storage'],[/^(?:personali[sz]ation)(?: settings)?$|^(?:ρυθμισεις )?εξατομικευσης$/,'personalization'],[/^(?:(?:desktop )?background|wallpaper)(?: settings)?$|^(?:ρυθμισεις )?(?:φοντου|ταπετσαριας)$/,'background'],[/^(?:colou?rs?|dark mode|light mode|theme)(?: settings)?$|^(?:ρυθμισεις )?χρωματων$/,'colors'],[/^(?:mouse|touchpad|trackpad)(?: settings)?$|^(?:ρυθμισεις )?ποντικιου$/,'mouse'],[/^(?:printers?|scanners?|printers and scanners)(?: settings)?$|^(?:ρυθμισεις )?εκτυπωτη$/,'printers'],[/^(?:accounts?|my account)(?: settings)?$|^(?:ρυθμισεις )?λογαριασμου$/,'accounts'],[/^(?:about(?: (?:this )?pc)?|system info(?:rmation)?|pc info)$|^πληροφοριες (?:συστηματος|υπολογιστη)$/,'about'],[/^(?:startup|startup apps|startup programs|start-?up)(?: settings)?$/,'startup'],[/^(?:mobile )?hotspot(?: settings)?$/,'hotspot']];

const PERCENT='(\\d{1,3})(?:\\s?%|\\s?percent|\\s?τοις εκατο)?';
const BY=`(?:\\s+(?:by|κατα)\\s+${PERCENT})?`;
// Input is accent-free lower case with number words already turned into digits.
function parseSystemCommand(s){
  if(typeof s!=='string')return null;
  s=s.replace(/[’‘]/g,"'").replace(/[.!?]+$/,'').replace(/^whats\b/i,"what's").replace(/\s+/g,' ').trim().replace(/^(?:please |παρακαλω )/,'').replace(/ please$/,'');
  // Determiners carry no meaning here: "mute my computer" = "mute computer".
  s=s.replace(/(^|\s)(?:my|the|this|our)(?=\s)/g,'$1').replace(/\s+/g,' ').trim();
  s=s.replace(/^(?:can you|could you|would you|please)\s+/,'');
  s=s.replace(/\bscreen brightness\b/,'brightness');
  // "The system volume", "my computer volume" and "the music volume" are all the one volume of the PC.
  if(/^(?:turn|bring|take|set|put|change|crank|lower|raise|increase|decrease|reduce|boost|mute|unmute|max)\b/.test(s))
    s=s.replace(/\b(?:(?:the|my) )?(?:(?:computer|pc|system|master|speaker|overall)(?:'s)? (?=(?:volume|sound)\b)|(?:music|media) (?=volume\b))/,'');
  s=s.replace(/^make (it|(?:the )?(?:sound|music|volume)) (?:a (?:little|bit)(?: bit)?|slightly) (louder|quieter|softer)$/,'make $1 $2 by 5')
    .replace(/^((?:lower|raise|reduce|increase|decrease) (?:the )?(?:sound|volume)) (?:a (?:little|bit)(?: bit)?|slightly)$/,'$1 by 5')
    .replace(/^((?:put|set|turn) (?:the )?volume) on (?=\d{1,3} ?(?:%|percent)?$)/,'$1 to ')
    .replace(/^make (?:my |the )?screen less bright$/,'dim the screen')
    .replace(/^make (?:my |the )?screen less (?:dark|dim)$/,'make screen brighter');
  // “Turn the volume down to 30%” names the level it should end at; “down 10 percent” is a step.
  s=s.replace(/^(?:turn|bring|lower|raise|drop|crank|put|push|reduce|increase|decrease|take)(?: (?:up|down))? (?:the |my )?(volume|sound|brightness|it)(?: (?:up|down))? to (?=\d{1,3} ?(?:%|percent)?$)/,(m,a)=>(a==='it'?'volume':a)+' ')
    .replace(/^(turn (?:it|(?:the )?(?:volume|sound|music|brightness)) (?:up|down)|turn (?:up|down) (?:the )?(?:volume|sound|music|brightness)) (?=\d{1,2} ?(?:%|percent)$)/,'$1 by ');
  // Everyday amounts become numbers: "max volume" = "volume 100", "turn it down a bit" = "... by 5".
  s=s.replace(/^(?:put |set |turn |crank )?(volume|sound|brightness|it)(?: all (?:the )?way up| (?:up )?to (?:max(?:imum)?|full|(?:the )?top|100))$|^(?:max(?:imum)?|full) (volume|sound|brightness)$|^(?:turn|crank) up (volume|sound|brightness) all (?:the )?way$/,(m,a,b,c)=>((a||b||c)==='it'?'volume':(a||b||c))+' 100')
    .replace(/^(?:put |set |turn )?(volume|sound|brightness)(?: all (?:the )?way down| (?:down )?to (?:min(?:imum)?|(?:the )?lowest|(?:the )?bottom))$|^(?:min(?:imum)?|lowest) (volume|sound|brightness)$/,(m,a,b)=>(a||b)+' 0')
    .replace(/^((?:set |put |turn )?(?:volume|sound|brightness)) (?:to )?(?:half(?: way)?|50 50)$/,'$1 50')
    .replace(/^((?:set |put |turn )?(?:volume|sound|brightness)) (?:to )?(?:a )?quarter$/,'$1 25')
    .replace(/^(?:make (?:screen|it|display) )?darker$/,'dimmer').replace(/^make (screen|display) darker$/,'make screen dimmer')
    .replace(/^(?:a (?:little|bit|tad|touch)(?: bit)?|slightly|little) (louder|quieter|softer|brighter|dimmer|darker)$/,(m,w)=>(w==='darker'?'dimmer':w)+' by 5')
    .replace(/^(turn (?:it|volume|sound|music|brightness) (?:up|down)|turn (?:up|down) (?:volume|sound|music|brightness)) (?:a (?:little|bit|tad|touch)(?: bit)?|slightly)$/,'$1 by 5')
    .replace(/^(?:much|a lot|way) (louder|quieter|brighter|dimmer)$/,'$1 by 20')
    .replace(/^(turn (?:it|volume|sound|music|brightness) (?:up|down)|turn (?:up|down) (?:volume|sound|music|brightness)|(?:louder|quieter|brighter|dimmer)) (?:a lot|lots|loads|way more|much more)$/,'$1 by 20')
    // Greek "λίγο" (a bit): "δυνάμωσε λίγο", "χαμήλωσε λίγο την ένταση".
    .replace(/^(δυναμωσε|αυξησε|ανεβασε|χαμηλωσε|μειωσε|κατεβασε)(?: λιγο( την ενταση| τον ηχο| τη μουσικη)?|( την ενταση| τον ηχο| τη μουσικη) λιγο)$/,(m,v,a,b)=>v+(a||b||'')+' κατα 5');
  let m;
  const level=v=>{const n=Number(v);return Number.isInteger(n)&&n>=0&&n<=100?n:null;};
  const step=v=>v===undefined?undefined:level(v)||undefined;
  const out=(control,extra={})=>({type:'system',control,...extra});
  // Volume
  if((m=s.match(rx(`^(?:(?:set|turn|put|change|make)\\s+)?(?:the\\s+)?(?:(?:music|media)\\s+)?(?:volume|sound)(?:\\s+level)?\\s+(?:to\\s+|at\\s+)?${PERCENT}$`)))||(m=s.match(rx(`^(?:(?:βαλε|γυρνα|αλλαξε)\\s+)?(?:την\\s+)?(?:ενταση|ηχο)\\s+(?:στο\\s+|στα\\s+)?${PERCENT}$`)))){const n=level(m[1]);return n===null?{type:'clarify',message:'Choose a volume between 0 and 100%.'}:out('volume-set',{level:n});}
  if((m=s.match(rx(`^(?:(?:turn|crank)\\s+(?:the\\s+)?(?:volume|sound|it|music)\\s+up|turn\\s+up\\s+(?:the\\s+)?(?:volume|sound|music)|volume\\s+up|louder|(?:make\\s+(?:it|sound|music|volume)\\s+louder)|(?:increase|raise)\\s+(?:the\\s+)?(?:volume|sound))${BY}$`)))||(m=s.match(rx(`^(?:δυναμωσε|αυξησε|ανεβασε)(?:\\s+(?:την\\s+ενταση|τον\\s+ηχο|τη\\s+μουσικη))?${BY}$`))))return out('volume-up',step(m[1])?{step:step(m[1])}:{});
  if((m=s.match(rx(`^(?:turn\\s+(?:the\\s+)?(?:volume|sound|it|music)\\s+down|turn\\s+down\\s+(?:the\\s+)?(?:volume|sound|music)|volume\\s+down|quieter|(?:make\\s+(?:it|sound|music|volume)\\s+(?:quieter|softer))|(?:decrease|lower|reduce)\\s+(?:the\\s+)?(?:volume|sound))${BY}$`)))||(m=s.match(rx(`^(?:χαμηλωσε|μειωσε|κατεβασε)(?:\\s+(?:την\\s+ενταση|τον\\s+ηχο|τη\\s+μουσικη))?${BY}$`))))return out('volume-down',step(m[1])?{step:step(m[1])}:{});
  if(/^(?:mute(?: the| my)?(?: sound| volume| audio| speakers| computer| pc| music)?|turn (?:the )?(?:sound|volume|audio) off|turn off (?:the )?(?:sound|volume|audio)|silence(?: the computer)?)$|^(?:σιγαση|βαλε (?:σε )?σιγαση|κλεισε τον ηχο|κανε σιγαση)$/.test(s))return out('mute');
  if(/^(?:unmute(?: the| my)?(?: sound| volume| audio| speakers| computer| pc| music)?|turn (?:the )?(?:sound|volume|audio) (?:back )?on|turn on (?:the )?(?:sound|volume|audio))$|^(?:ανοιξε τον ηχο|βγαλε (?:απο )?(?:τη )?σιγαση|αναιρεση σιγασης)$/.test(s))return out('unmute');
  // "The sound isn't working": look at what Windows is doing and put it right, instead of explaining where to click.
  if(/^(?:check|fix|test|troubleshoot|repair) (?:sound|audio|speakers?|headphones|volume)$/.test(s))return out('sound-check');
  // Brightness
  if((m=s.match(rx(`^(?:(?:set|turn|put|change)\\s+)?(?:the\\s+)?(?:screen\\s+)?brightness\\s+(?:to\\s+|at\\s+)?${PERCENT}$`)))||(m=s.match(rx(`^(?:(?:βαλε|αλλαξε)\\s+)?(?:τη\\s+|την\\s+)?φωτεινοτητα\\s+(?:στο\\s+|στα\\s+)?${PERCENT}$`)))){const n=level(m[1]);return n===null?{type:'clarify',message:'Choose a brightness between 0 and 100%.'}:out('brightness-set',{level:n});}
  if((m=s.match(rx(`^(?:(?:make )?(?:the |it )?(?:screen )?brighter|brighter|brightness up|turn (?:the )?brightness up|turn up (?:the )?brightness|(?:increase|raise) (?:the )?(?:screen )?brightness)${BY}$`)))||(m=s.match(rx(`^(?:(?:αυξησε|ανεβασε|δυναμωσε) (?:τη |την )?φωτεινοτητα|πιο φωτεινη οθονη|φωτεινοτερη οθονη)${BY}$`))))return out('brightness-up',step(m[1])?{step:step(m[1])}:{});
  if((m=s.match(rx(`^(?:(?:make )?(?:the |it )?(?:screen )?dimmer|dimmer|dim (?:the )?screen|brightness down|turn (?:the )?brightness down|turn down (?:the )?brightness|(?:decrease|lower|reduce) (?:the )?(?:screen )?brightness)${BY}$`)))||(m=s.match(rx(`^(?:(?:μειωσε|χαμηλωσε|κατεβασε) (?:τη |την )?φωτεινοτητα|πιο σκοτεινη οθονη|σκοτεινιασε (?:την )?οθονη|σκοτεινιασε)${BY}$`))))return out('brightness-down',step(m[1])?{step:step(m[1])}:{});
  // Battery
  if(/^(?:(?:what(?:'s| is) (?:my |the )?)?battery(?: level| status| percentage| life)?|how much battery(?: do i have| is left| have i got)?(?: left)?|how(?:'s| is) (?:my |the )?battery(?: doing| looking)?|check (?:my |the )?battery|(?:is|am) (?:(?:my )?(?:laptop|pc|computer|battery) |i |it )?(?:charging|plugged in)|(?:laptop|pc|computer|battery) charging)$|^(?:μπαταρια|ποση μπαταρια (?:εχω|εχει μεινει|μου εμεινε)|ποσο (?:εχει )?μπαταρια|φορτιζει;?)$/.test(s))return out('battery');
  if(/^(?:turn|switch|shut) off (?:screen|display|monitors?|screens)(?: now)?$|^(?:turn|switch) (?:screen|display|monitors?) off$|^(?:screen|display|monitor) off$|^(?:sleep|blank) (?:screen|display|monitors?)$|^κλεισε (?:την )?οθονη$/.test(s))return out('screen-off');
  // Lock
  if(/^lock(?: (?:my|the|this))? (?:computer|pc|screen|laptop|windows|workstation)(?: now)?$|^(?:κλειδωσε|κλειδωμα)(?: (?:τον|το|την))? (?:υπολογιστη|pc|οθονη|λαπτοπ)$/.test(s))return out('lock');
  // Keyboard language: "switch my keyboard to Greek", "change the keyboard language to English".
  if((m=s.match(/^(?:switch|change|set|put)(?: (?:keyboard|input)(?: language| layout)?)? (?:to|into) (.+?)(?: keyboard| layout)?$/))&&/keyboard|input|layout/.test(s)||(m=s.match(/^(?:type in|use (?:a |an )?)(.+?) keyboard$/))||(m=s.match(/^(?:αλλαξε|βαλε|γυρνα)(?: (?:το )?πληκτρολογιο| (?:τη )?γλωσσα (?:του )?πληκτρολογιου)? (?:σε|στα) (.+?)$/))&&/πληκτρολογ/.test(s)){
    const word=m[1].replace(/^(?:the )/,'').trim();const language=KEYBOARD_WORDS[word];
    return language?out('keyboard',{language}):{type:'clarify',message:'I can switch the keyboard to Greek, English, German, French, Spanish or Italian, if that layout is installed in Windows.'};
  }
  // Questions Windows Settings answers on its own page; Talby opens it and says so.
  if(/^(?:check for(?: windows)? updates|(?:are there|any)(?: windows)? updates(?: available)?|update windows|install(?: windows)? updates|is windows up to date|is (?:computer|pc|laptop|windows) up to date|do i (?:have|need) (?:any |windows )?updates|does (?:computer|pc|laptop) need (?:an |any )?updates?)$/.test(s))return out('settings',{page:'update'});
  if(/^(?:open |show )?(?:dark|light) (?:mode|theme) settings$|^(?:open |show )?(?:colou?rs?|theme|personali[sz]ation) settings$/.test(s))return out('settings',{page:'colors'});
  // Caps Lock: read and set for real, so "TURN OFF CAPS LOCK" works without hunting for the key.
  if((m=s.match(/^(?:(turn|switch|put|set) )?caps ?lock(?: key)? (on|off)$|^(turn on|turn off|switch on|switch off|enable|disable|unlock|lock|release|undo|stop) caps ?lock(?: key)?$/)))return out('caps-lock',{state:m[2]||(/on|enable|^lock/.test(m[3])?'on':'off')});
  if(/^(?:is )?caps ?lock (?:on|off|enabled|active|stuck)$|^(?:check|what(?:'s| is)) caps ?lock(?: state| status)?$|^why (?:is|are) (?:everything|it|text|typing|letters|keyboard) (?:typing |coming out |written |showing )?(?:in )?(?:all )?(?:caps|capitals|capital letters|uppercase)$|^why am i typing in (?:all )?(?:caps|capitals|capital letters|uppercase)$/.test(s))return out('caps-lock');
  // Dark mode: switched for real (apps and the taskbar), not just a Settings page.
  if((m=s.match(/^(?:(turn on|switch on|switch to|enable|use|go|change to|put on|set to|activate)\s+)?(dark|light)(?: mode| theme| colou?rs?)(?: (on|off))?(?: please)?$|^(turn off|switch off|disable|deactivate|stop)\s+(dark|light)(?: mode| theme)$|^(?:make|set|turn)(?: windows| (?:the )?(?:computer|pc|laptop))? (dark|light)(?: mode)?$|^(?:βαλε |ενεργοποιησε )?(σκοτειν|φωτειν)(?:ο|η) (?:θεμα|λειτουργια)$/))){
    const word=m[2]||m[5]||m[6]||(m[7]==='σκοτειν'?'dark':m[7]?'light':''),off=!!m[4]||m[3]==='off';
    return out('dark-mode',{state:(word==='dark')!==off?'on':'off'});
  }
  if(/^(?:change|set|pick|choose|update|switch) (?:desktop |computer |pc |screen )?(?:wallpaper|background|desktop background|desktop picture)(?: (?:picture|image|photo))?$|^(?:new|different) (?:wallpaper|desktop background)$|^(?:open |show )?(?:wallpaper|background) settings$|^αλλαξε (?:την )?ταπετσαρια$/.test(s))return out('settings',{page:'background'});
  // Windows doesn't let apps switch airplane mode, so Talby opens its switch.
  if(/^(?:(?:turn|switch|put) (?:on|off) airplane mode|airplane mode(?: on| off)?|(?:enable|disable) airplane mode|(?:turn|switch|put) airplane mode (?:on|off)|(?:open|show) airplane mode(?: settings)?|flight mode(?: on| off)?|(?:turn|switch) (?:on|off) flight mode)$/.test(s))return out('settings',{page:'airplane'});
  if(/^(?:disk cleanup|clean ?up (?:my )?(?:disk|drive|storage|pc|computer)|free up (?:some )?(?:disk )?space|make (?:more )?space(?: on (?:my )?(?:pc|computer|laptop|disk))?)$/.test(s))return out('settings',{page:'storage'});
  {const need=batteryNeed(s);if(need!==null)return out('battery',{minutes:need});}
  if(/^how (?:long|much longer) (?:will|does|can|is|until|till|before) (?:battery|laptop|pc|computer)(?: (?:going to )?(?:last|dies?|runs? out|is empty|hold(?: out)?|run on battery))(?: for)?$|^when (?:will|does|is) (?:battery|laptop|pc|computer) (?:going to )?(?:die|run out|be empty|be dead)$|^how much (?:battery )?time (?:is |do i have )?left on battery$|^battery time(?: left)?$/.test(s))return out('battery');
  {const state=require('./pc-state.cjs').parsePcState(s);if(state)return state;}
  {const info=require('./pc-info.cjs').parsePcInfo(s);if(info)return info;}
  // Disk space is read straight from the drive, so the answer is instant and needs no window.
  if(/^(?:how much (?:storage|disk space|disk|space|free space|room|hard drive space|ssd space)(?: do i have| is left| have i got| is free| left| is there)?(?: (?:left|free))?(?: on (?:(?:my|this|the) )?(?:pc|computer|laptop|disk|drive|hard drive|ssd|c drive))?|is (?:my )?(?:disk|drive|hard drive|ssd|computer|pc|laptop|c drive) (?:full|nearly full|almost full|running out of space)|am i running (?:out|low) (?:of|on) (?:space|storage|disk space)|(?:check|show)(?: me)?(?: my| the)? (?:storage|disk space|free space|disk)|(?:free|disk|storage) space(?: left)?|disk usage|storage left|ποσο (?:χωρο|ελευθερο χωρο) (?:εχω|εχει)(?: ο δισκος| ο υπολογιστης)?|χωρος (?:στο )?δισκο)$/.test(s))return out('disk');
  // Settings Windows keeps for the person: the exact page, with what to click there.
  for(const [re,page] of [
    [/^(?:turn|switch) (?:on|off) (?:battery|energy) saver$|^(?:battery|energy) saver(?: on| off| settings)?$|^(?:save|conserve) (?:battery|power)$|^how long will (?:battery|it) last$|^(?:check )?battery (?:life|time) (?:left|remaining)$/,'battery-saver'],
    [/^(?:what|which) apps? (?:(?:are|is) )?(?:using|draining|eating|killing)(?: the)?(?: most)? (?:battery|power)$|^(?:why is|why's) (?:battery|power) (?:draining|dying|going down) (?:so )?(?:fast|quickly)$|^(?:what(?:'s| is) )?(?:draining|using|eating) (?:battery|power)$|^battery usage(?: by app)?$/,'battery-use'],
    [/^(?:make|change) (?:the )?(?:cursor|mouse pointer|pointer|mouse cursor|mouse) (?:bigger|larger|smaller|colou?r|size)$|^(?:bigger|larger) (?:cursor|mouse pointer|pointer)$|^(?:cursor|pointer) size$/,'pointer'],
    [/^(?:turn|switch) (?:on|off) (?:magnifier|screen magnifier)$|^(?:open|start) magnifier$|^magnifier(?: settings)?$/,'magnifier'],
    [/^(?:turn|switch) (?:on|off) (?:closed )?captions?$|^(?:closed )?captions?(?: settings)?$|^(?:change|set) (?:the )?caption(?:s)? (?:style|size)$/,'captions'],
    [/^(?:turn|switch) (?:on|off) (?:sticky|filter|toggle) keys$|^(?:sticky|filter|toggle) keys(?: settings)?$/,'sticky-keys'],
    [/^(?:turn|switch) (?:on|off) (?:animations?|animation effects|visual effects|transparency(?: effects)?)$|^(?:reduce|stop|disable) (?:animations?|motion)$/,'visual-effects'],
    [/^(?:turn|switch) (?:on|off) narrator$|^(?:open|start) narrator$|^narrator(?: settings)?$/,'narrator'],
    [/^(?:turn|switch) (?:on|off) (?:high contrast|contrast themes?)$|^high contrast(?: mode)?(?: on| off)?$/,'contrast'],
    [/^(?:change|set|increase|lower) (?:screen |display |monitor )?refresh rate$|^refresh rate(?: settings)?$/,'display-advanced'],
    [/^(?:turn|switch) (?:on|off) hdr$|^hdr(?: settings| on| off)?$/,'hdr'],
    [/^(?:switch|change|set|move) (?:audio|sound|output)(?: output)? to (?:headphones|headset|speakers|earbuds|tv|monitor|bluetooth)$|^(?:change|set|choose) (?:default )?(?:speakers?|audio output|output device|playback device|sound output)$|^(?:test|check) (?:microphone|mic)$|^is (?:microphone|mic) working$/,'sound-output'],
    [/^(?:check for|update|install|get) (?:driver|drivers)(?: updates)?$|^driver updates$/,'driver-updates'],
    [/^(?:show|see|find|what(?:'s| is)) (?:wi-?fi password|password (?:for|of) wi-?fi|wi-?fi network password)$|^forget (?:this |that )?(?:wi-?fi(?: network)?|network)$|^(?:manage|show) (?:known|saved) (?:wi-?fi )?networks$/,'wifi-networks'],
    [/^(?:reset|repair) (?:network|internet|wi-?fi)(?: settings| connection)?$|^network reset$/,'network-reset'],
    [/^(?:run|start|do) (?:a )?(?:quick |full )?(?:virus|malware|security|defender) scan$|^scan (?:pc|computer|laptop) for (?:viruses|malware)$|^(?:check|is) (?:firewall|windows firewall)(?: on| working)?$|^(?:turn|switch) on (?:windows )?(?:defender|antivirus|firewall)$|^(?:open )?windows (?:security|defender)$/,'security'],
    [/^(?:change|reset|update) (?:windows |pc |computer |login |sign-?in )?password$|^(?:set|change|add) (?:a )?pin$|^(?:set up|turn on|enable) windows hello$|^(?:sign-?in|login) options$/,'sign-in'],
    [/^(?:add|create) (?:a )?(?:new )?(?:user|account|user account|person)(?: to (?:pc|computer|this pc))?$|^(?:manage|show) (?:other )?users$/,'other-users'],
    [/^(?:turn|switch) (?:on|off) clipboard sync$|^sync clipboard(?: across devices)?$/,'clipboard'],
    [/^back ?up (?:files|pc|computer|laptop|documents|photos)(?: to onedrive)?$|^(?:windows )?backup(?: settings)?$/,'backup'],
    [/^(?:turn|switch) (?:on|off) (?:xbox )?game bar$|^(?:open )?(?:xbox )?game bar(?: settings)?$|^record (?:the )?last (?:30 seconds|minute|few minutes)$/,'game-bar'],
    [/^(?:show|turn on|enable) (?:file )?(?:extensions|file name extensions|file types)$/,'hidden-files'],
    [/^(?:change|set|fix|update) (?:time ?zone|clock|time)$|^sync (?:clock|time)(?: now)?$|^(?:clock|time) is wrong$/,'time'],
    [/^(?:add|change|switch|remove) (?:a )?(?:keyboard layout|keyboard language|input language)$/,'language'],
    [/^(?:change|set|increase|decrease|adjust) (?:mouse|cursor|pointer|touchpad) (?:speed|sensitivity)$|^(?:make )?(?:mouse|cursor) (?:faster|slower)$/,'mouse'],
    [/^(?:rotate|flip) (?:screen|display|monitor)$|^(?:change|set) (?:display |screen )?(?:scale|scaling|resolution|orientation)$|^(?:make )?(?:everything|apps) (?:bigger|smaller) on (?:screen|display)$/,'display'],
  ])if(re.test(s))return out('settings',{page});
  // Screen recording uses Snipping Tool's documented link (ms-screenclip, capture/video).
  if(/^(?:start |make |do )?(?:a )?(?:screen ?record(?:ing)?|record(?:ing)? (?:of )?(?:the |my )?screen)(?: now)?$|^record (?:screen|what(?:'s| is) on (?:screen|my screen))$|^(?:start|begin) recording (?:screen|my screen|the screen)$/.test(s))return out('settings',{page:'screen-record'});
  // Keeping the PC awake: Talby holds a Windows wake request itself, for a set time.
  {const time=s.match(/ for (?:(an?|one|half an|\d{1,3}) (hours?|minutes?|mins?|hrs?)|(?:the )?(?:next )?(\d{1,3}) ?(h|m))$/);
    const minutes=time?(time[1]==='half an'?30:(/^an?$|^one$/.test(time[1]||'')?1:+(time[1]||time[3])))*(/^h/.test(time[2]||time[4])&&time[1]!=='half an'?60:1):null;
    const core=time?s.slice(0,time.index):s;
    if(/^(?:keep|leave) (?:screen|pc|computer|laptop|display|it) (?:on|awake|from sleeping|from going to sleep)$|^(?:don'?t|do not) let (?:screen|pc|computer|laptop|it) (?:sleep|go to sleep|turn off|lock)$|^(?:stop|prevent) (?:screen|pc|computer|laptop) (?:from )?(?:sleeping|going to sleep|turning off)$|^(?:turn|switch) off sleep(?: mode)?$|^(?:disable|pause|no) sleep(?: mode)?$|^stay awake$|^keep awake$/.test(core)){
      if(minutes!==null&&(minutes<1||minutes>720))return {type:'clarify',message:'I can keep your PC awake for 1 minute up to 12 hours.'};
      return out('keep-awake',{minutes:minutes??60});}
    if(/^(?:let (?:screen|pc|computer|laptop|it) (?:sleep|go to sleep|turn off)(?: again)?|(?:stop|cancel|end) keep(?:ing)? (?:screen|pc|computer|laptop|it) (?:on|awake)|(?:turn|switch) sleep (?:back )?on|allow sleep(?: again)?)$/.test(s))return out('keep-awake',{minutes:0});
  }
  // Things Windows keeps for the person to switch themselves: Talby opens the exact page and says what to click.
  if(/^(?:which|what) (?:apps|programs) (?:start|run|open|launch) (?:with|when) (?:windows|my (?:pc|computer|laptop))(?: starts| boots)?$|^(?:manage|change|show|see|stop|disable)(?: my)? (?:startup|start-?up) (?:apps|programs|items)$|^(?:turn|switch) off (?:startup|start-?up) (?:apps|programs|items)$|^(?:stop|keep) (?:apps|programs) (?:from )?(?:starting|opening|launching) (?:with|at|when) (?:windows|startup)(?: starts)?$|^(?:make|speed up) (?:my )?(?:pc|computer|laptop) (?:start|boot) faster$/.test(s))return out('settings',{page:'startup'});
  if(/^(?:turn|switch) (?:on|off) (?:the |my )?(?:mobile )?hotspot$|^(?:turn|switch) (?:the |my )?(?:mobile )?hotspot (?:on|off)$|^(?:enable|disable|start|stop) (?:the |my )?(?:mobile )?hotspot$|^share (?:pc'?s |computer'?s |laptop'?s )?(?:internet|connection|wi-?fi)(?: with (?:my )?(?:phone|tablet|other devices?))?$/.test(s))return out('settings',{page:'hotspot'});
  if(/^(?:show|see|reveal|unhide|display) (?:me )?(?:the )?hidden (?:files|folders|files and folders)$|^(?:turn on|enable) hidden (?:files|folders)$/.test(s))return out('settings',{page:'hidden-files'});
  // "Open apps and features" / "installed apps" is the app list in Settings, not two apps to launch.
  if(/^(?:open |show |go to )?(?:apps (?:and|&) features|installed apps|programs and features|add or remove programs)$/.test(s))return out('settings',{page:'apps'});
  if(/^(?:uninstall|remove|delete|get rid of) (?:an? )?(?:app|apps|program|programs|software)$|^(?:uninstall|get rid of) (?!this |that |these |those |all |it$)[a-z0-9][\w .+&-]{1,40}$|^(?:remove|delete) (?:the )?(?:app|program) [a-z0-9][\w .+&-]{1,40}$/.test(s))return out('settings',{page:'uninstall'});
  if(/^(?:delete|clear|clean(?: up)?|remove|empty) (?:my |the |all )?(?:temporary|temp|junk) files$|^(?:clean up|clean) (?:my )?(?:pc|computer|laptop|disk|drive|hard drive)$/.test(s))return out('settings',{page:'temp-files'});
  // Settings pages: "open my settings", "open sound settings", "show display settings".
  if((m=s.match(/^(?:open|show|go to|take me to|bring up)(?: (?:windows|computer|pc|system))? (.+?)$|^(?:ανοιξε|δειξε|πηγαινε στις)(?: (?:τις|μου τις))? (.+?)$/))&&/settings|ρυθμισεις|control panel|windows update|^(?:open|show) about|πληροφοριες/.test(s)&&!/wi-?fi|bluetooth|night ?light|νυχτερινο/.test(s)){
    let word=(m[1]||m[2]).replace(/^(?:windows |pc |computer |system |the |my )/,'').replace(/^(?:the |my )/,'').replace(/^settings (?:for|of) (?:the |my )?(.+)$/,'$1').trim();
    if(word!=='settings'&&!/^ρυθμισεις/.test(word))word=word.replace(/ settings$/,'');
    const hit=PAGE_WORDS.find(([re])=>re.test(word))||PAGE_WORDS.find(([re])=>re.test(word+' settings'));
    if(hit)return out('settings',{page:hit[1]});
    return null;
  }
  // Wi-Fi and Bluetooth: "turn Bluetooth on" flips the radio; "Bluetooth settings" opens the page.
  for(const [word,control] of [['wi-?fi','wifi-settings'],['bluetooth','bluetooth-settings']]){
    const re=rx(`^(?:(?:open|show)(?: the)? )?${word}(?: settings)?$|^ρυθμισεις ${word}$|^(?:το )?${word}$|^(?:connect|pair)(?: (?:me|computer|pc|laptop))? (?:to|with) (?:a |an )?(?:new )?${word}(?: network| device| headphones| speaker)?$|^(?:show|list|find)(?: me)?(?: available| nearby)? ${word} (?:networks|devices)$`);
    if(re.test(s))return out(control);
    // Off and on again (CAT-A414), in one go.
    if(rx(`^(?:restart|reboot|power cycle|cycle|toggle|refresh|reconnect) (?:the )?${word}(?: (?:connection|adapter|again))?$|^(?:turn|switch) (?:the )?${word} off and (?:then )?(?:back )?on(?: again)?$`).test(s))return out(control,{state:'restart'});
    let m=s.match(rx(`^(?:turn|switch) (on|off) (?:the )?${word}$|^(?:turn|switch) (?:the )?${word} (on|off)$|^(enable|disable) (?:the )?${word}$|^(ανοιξε|κλεισε|ενεργοποιησε|απενεργοποιησε) (?:το )?${word}$`));
    if(word==='wi-?fi'&&/^(?:disconnect|go offline)(?: (?:me|computer|pc|laptop))?(?: (?:from|off)(?: the)?)?(?: wi-?fi| internet| network)?$/.test(s)&&/wi-?fi|internet|network/.test(s))return out(control,{state:'off'});
    if(m){const w=m[1]||m[2]||m[3]||m[4];return out(control,{state:/^(?:on|enable|ανοιξε|ενεργοποιησε)$/.test(w)?'on':'off'});}
  }
  // "Connect my headphones": pairing happens on the Bluetooth page.
  if(/^(?:connect|pair|add)(?: to)?(?: (?:new|wireless|bluetooth))? (?:headphones|headset|earbuds|earphones|airpods|speakers?|mouse|keyboard|controller)(?: (?:to|with) (?:computer|pc|laptop))?$/.test(s))return out('bluetooth-settings');
  // Night light has no public switch: Talby opens its settings page and says so.
  if(/^(?:(?:open|show)(?: the)? )?night ?light(?: settings| on| off)?$|^(?:turn (?:on|off)|enable|disable|switch (?:on|off)) (?:the )?night ?light$|^turn (?:the )?night ?light (?:on|off)$|^(?:ανοιξε |κλεισε )?(?:το )?νυχτερινο φως$/.test(s))return out('nightlight-settings');
  return null;
}

function validateSystemStep(step){
  if(!step||step.type!=='system')return null;
  if(!CONTROLS.includes(step.control))throw new Error('This computer control is not supported.');
  const keys=Object.keys(step).filter(k=>!['type','control'].includes(k));
  if(step.control==='app-volume')return require('./app-volume.cjs').validateAppVolume(step);
  if(step.control==='sound-device')return require('./sound-device.cjs').validateSoundDevice(step);
  if(step.control==='tweak')return require('./windows-tweaks.cjs').validateTweak(step);
  if(step.control==='check')return require('./whats-wrong.cjs').validateWrong(step);
  if(step.control==='battery'&&step.minutes!==undefined){if(!Number.isInteger(step.minutes)||step.minutes<1||step.minutes>720||keys.some(k=>k!=='minutes'))throw new Error('Choose up to 12 hours.');return {type:'system',control:'battery',minutes:step.minutes};}
  if(step.control==='state'){if(!require('./pc-state.cjs').WHAT.includes(step.what)||keys.some(k=>k!=='what'))throw new Error('Talby can’t read that setting.');return {type:'system',control:'state',what:step.what};}
  const set=step.control.endsWith('-set'),relative=/-(?:up|down)$/.test(step.control);
  if(set){if(!Number.isInteger(step.level)||step.level<0||step.level>100||keys.some(k=>k!=='level'))throw new Error('Choose a level between 0 and 100.');return {type:'system',control:step.control,level:step.level};}
  if(relative){if(step.step!==undefined&&(!Number.isInteger(step.step)||step.step<1||step.step>100)||keys.some(k=>k!=='step'))throw new Error('Choose a step between 1 and 100.');return {type:'system',control:step.control,...(step.step!==undefined?{step:step.step}:{})};}
  if(step.control==='keyboard'){if(!Object.hasOwn(KEYBOARDS,step.language)||keys.some(k=>k!=='language'))throw new Error('Choose a supported keyboard language.');return {type:'system',control:'keyboard',language:step.language};}
  if(step.control==='keep-awake'){if(!Number.isInteger(step.minutes)||step.minutes<0||step.minutes>720||keys.some(k=>k!=='minutes'))throw new Error('Choose up to 12 hours.');return {type:'system',control:'keep-awake',minutes:step.minutes};}
  if(step.control==='settings'){if(!Object.hasOwn(PAGES,step.page)||keys.some(k=>k!=='page'))throw new Error('Choose a Windows Settings page Talby knows.');return {type:'system',control:'settings',page:step.page};}
  if(step.control==='caps-lock'){if(step.state!==undefined&&!['on','off'].includes(step.state)||keys.some(k=>k!=='state'))throw new Error('Choose on or off.');return {type:'system',control:'caps-lock',...(step.state?{state:step.state}:{})};}
  if((step.control==='wifi-settings'||step.control==='bluetooth-settings')&&step.state!==undefined||step.control==='dark-mode'){if(!['on','off',...(step.control==='dark-mode'?[]:['restart'])].includes(step.state)||keys.some(k=>k!=='state'))throw new Error('Choose on or off.');return {type:'system',control:step.control,state:step.state};}
  if(keys.length)throw new Error('This computer control takes no options.');
  return {type:'system',control:step.control};
}

class SystemHost {
  // The first call can wait on Windows Defender scanning the helper and .NET starting cold, which takes
  // longer than 6 s on a slow or freshly started PC; later calls are quick.
  constructor({resources,manifest,platform=process.platform,arch=process.arch,spawnProcess=spawn,timeout=6000,coldTimeout=20000}){Object.assign(this,{resources,manifest,platform,arch,spawnProcess,timeout,coldTimeout});this.verified=null;this.warm=false;
    // Helpers built with --serve support (manifest.serve) stay running between requests.
    this.server=manifest?.serve===true?new HelperServer({binary:path.join(resources||'','native-host/TalbySystemHost.exe'),spawnProcess}):null;}
  // The helper's reply, checked the same way for both transports.
  #settle(result){
    if(result?.ok===true){this.warm=true;return result.data;}
    const e=result?.error;if(!e||typeof e.message!=='string'||e.message.length>300)throw new Error('Windows returned an invalid result.');
    this.warm=true;throw Object.assign(new Error(e.message),{code:typeof e.code==='string'&&/^[a-z_]{1,40}$/.test(e.code)?e.code:'unavailable',mayHaveRun:e.mayHaveRun===true,notStarted:e.mayHaveRun!==true});
  }
  stop(){this.server?.stop();}
  prestart(){if(!this.available||!this.server)return;this.#verify().then(()=>this.server?.prestart()).catch(()=>{});}
  get available(){return this.platform==='win32'&&this.arch==='x64'&&!!this.manifest;}
  async #verify(){
    if(!this.available)throw Object.assign(new Error('Quick computer controls need Talby on 64-bit Windows.'),{notStarted:true});
    if(!this.verified)this.verified=(async()=>{
      const m=this.manifest;if(m.protocol!==1||m.platform!=='windows-x64'||!Array.isArray(m.files)||!m.files.some(f=>f.path==='native-host/TalbySystemHost.exe'))throw new Error('The Windows controls helper is missing. Reinstall Talby.');
      for(const entry of m.files){const root=path.resolve(this.resources),file=path.resolve(root,entry.path);if(!file.startsWith(root+path.sep)||entry.path.includes('..'))throw new Error('Invalid Windows helper path.');const stat=await fs.lstat(file),bytes=await fs.readFile(file);if(!stat.isFile()||stat.isSymbolicLink()||bytes.length!==entry.bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw new Error('Windows helper integrity check failed. Reinstall Talby.');}
      return true;
    })().catch(error=>{this.verified=null;throw Object.assign(error,{notStarted:true});});
    return this.verified;
  }
  // A caller's own shorter limit (a quick lookup) also gets the cold-start allowance on the first call.
  async call(packet,{signal,timeout:limit}={}){
    const base=limit??this.timeout,timeout=this.warm?base:Math.max(base,this.coldTimeout);
    await this.#verify();signal?.throwIfAborted();
    if(this.server){
      let sent=false;const pending=this.server.request(packet,{timeout,signal,started:()=>{sent=true;}});
      if(pending){
        let result;
        try{result=await pending;}
        catch(error){
          // The helper never started (bad binary, blocked spawn), so nothing ran: stop using the server and answer one-shot.
          if(error.notStarted){this.server=null;}
          else{if(sent&&error.mayHaveRun===undefined&&!error.notStarted)error.mayHaveRun=true;throw error;}
        }
        if(result!==undefined)return this.#settle(result);
      }
    }
    const binary=path.join(this.resources,'native-host/TalbySystemHost.exe');
    return new Promise((resolve,reject)=>{
      let child,done=false,sent=false,parts=[],size=0;
      const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);if(error){child?.kill();if(sent&&error.mayHaveRun===undefined&&!error.notStarted)error.mayHaveRun=true;reject(error);}else resolve(value);};
      const abort=()=>finish(Object.assign(new Error('Cancelled.'),{cancelled:true,notStarted:!sent}));
      const timer=setTimeout(()=>finish(new Error('Windows did not respond in time. Nothing was retried.')),timeout);timer.unref?.();
      try{child=this.spawnProcess(binary,[],{stdio:['pipe','pipe','pipe'],windowsHide:true,shell:false});}catch{finish(Object.assign(new Error('The Windows controls helper is unavailable.'),{notStarted:true}));return;}
      child.stdin.on('error',()=>{});child.stderr.on('data',()=>{});
      child.stdout.on('data',chunk=>{size+=chunk.length;if(size>65536)finish(new Error('Windows returned too much information.'));else parts.push(chunk);});
      child.once('error',()=>finish(Object.assign(new Error('The Windows controls helper could not start.'),{notStarted:true})));
      child.once('close',()=>{if(done)return;try{const result=JSON.parse(Buffer.concat(parts).toString('utf8'));this.warm=true;if(result.ok===true)return finish(null,result.data);const e=result.error;if(!e||typeof e.message!=='string'||e.message.length>300)throw new Error();finish(Object.assign(new Error(e.message),{code:typeof e.code==='string'&&/^[a-z_]{1,40}$/.test(e.code)?e.code:'unavailable',mayHaveRun:e.mayHaveRun===true,notStarted:e.mayHaveRun!==true}));}catch{finish(new Error('Windows returned an invalid result.'));}});
      signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)return abort();
      try{sent=true;child.stdin.end(JSON.stringify(packet));}catch{finish(new Error('The request could not be delivered to Windows.'));}
    });
  }
}

const readBack=state=>({state,method:'system-read-back'});
// The system drive (C: on Windows), read with the operating system's own numbers.
async function readDiskSpace(){
  const root=process.platform==='win32'?(process.env.SystemDrive||'C:')+'\\':'/';
  const st=await require('node:fs').promises.statfs(root);
  return {drive:process.platform==='win32'?root.slice(0,2):root,free:st.bavail*st.bsize,total:st.blocks*st.bsize};
}
function gigabytes(bytes){const gb=bytes/1e9;return gb>=100?Math.round(gb)+' GB':gb>=10?gb.toFixed(0)+' GB':gb>=1?gb.toFixed(1)+' GB':Math.round(bytes/1e6)+' MB';}
function diskMessage(info){
  if(!info||!(info.total>0)||!(info.free>=0))return 'Windows did not report the free space.';
  const pct=Math.round(info.free/info.total*100),on=info.drive?` on ${info.drive}`:'';
  const tip=info.free<5e9||pct<5?' That’s very low: Windows may slow down and updates can fail. Say “Open storage settings” to free up space.':pct<15?' It’s getting low. Say “Open storage settings” to see what’s using it.':'';
  return `You have ${gigabytes(info.free)} free${on}, out of ${gigabytes(info.total)} (${pct}% free).${tip}`;
}
const span=minutes=>minutes>=60?Math.floor(minutes/60)+' h'+(minutes%60?` ${minutes%60} min`:''):minutes+' min';
const clock=at=>require('./clock.cjs').clockTime(at);
// "Will my battery last until six?" (CAT-A385): the minutes from now until the time that was said; without am or pm, the next one.
function batteryNeed(s,now=new Date()){
  let m=/^(?:will|would|can|does|is) (?:battery|laptop|pc|computer|charge) (?:going to )?(?:last|make it|survive|hold(?: out)?|be enough)(?: me)? (?:(?:for )?(?:another )?(\d{1,3}|an?) (more )?(hours?|minutes?|mins?)(?: more)?|(?:until|till|til|to) (\d{1,2})(?:[:. ](\d{2}))?(?: ?(am|pm|o'?clock))?|(?:until|till|til) (noon|midday|midnight))$/.exec(s.replace(/\banother (?=hour)/,'an '));
  if(!m)return null;
  if(m[3]){const n=/^a/.test(m[1])?1:+m[1],minutes=/^h/.test(m[3])?n*60:n;return minutes>=1&&minutes<=720?minutes:null;}
  let hour=m[7]?(m[7]==='midnight'?0:12):+m[4];const minute=+(m[5]||0);if(hour>23||minute>59)return null;
  if(m[6]==='pm'&&hour<12)hour+=12;else if(m[6]==='am'&&hour===12)hour=0;
  const either=!m[7]&&hour<=12&&!/^[ap]m$/.test(m[6]||''),day=1440,gap=((hour*60+minute-now.getHours()*60-now.getMinutes())%day+day)%day;
  const minutes=either?gap%720:gap;return minutes>=1&&minutes<=720?minutes:null;
}
function batteryMessage(b,need=null,now=new Date()){
  if(need!==null&&b?.present!==false&&Number.isInteger(b?.percent)){
    if(b.pluggedIn||b.charging)return `Yes, as long as it stays plugged in. The battery is at ${b.percent}%.`;
    if(!Number.isInteger(b.minutesLeft))return `The battery is at ${b.percent}%. Windows hasn’t worked out how long that lasts yet; ask again in a few minutes.`;
    const left=`At this pace it lasts about ${span(b.minutesLeft)}, until ${clock(new Date(now.getTime()+b.minutesLeft*60000))}`;
    // Windows' estimate moves with what is running, so anything within a fifth is called close.
    return b.minutesLeft>=need*1.2?`Yes. ${left}.`:b.minutesLeft>=need*.85?`It will be close. ${left}. Say “Turn the brightness down” to win some time.`:`No, better plug it in. ${left}.`;
  }
  if(!b||b.present===false)return 'This computer has no battery. It is running on mains power.';
  if(b.percent===null||b.percent===undefined)return 'Windows did not report a battery level.';
  const parts=[`Battery is at ${b.percent}%`];
  if(b.charging)parts.push('and charging');else if(b.pluggedIn)parts.push('and plugged in');else if(Number.isInteger(b.minutesLeft))parts.push(`with about ${span(b.minutesLeft)} left, until ${clock(new Date(now.getTime()+b.minutesLeft*60000))}`);
  const unknown=!b.charging&&!b.pluggedIn&&!Number.isInteger(b.minutesLeft);
  return parts.join(' ')+'.'+(unknown?' Windows is still working out how long that lasts.':'')+(b.saver?' Battery saver is on.':'');
}

// One look at the sound: nothing connected, muted, turned down, playing somewhere else, or nothing playing at all.
// Muted and very low are put right at once (and can be undone); choosing other speakers stays with the person.
const QUIET_BELOW=20,HEARD_AT=40;
async function checkSound({host,openSettings,signal}){
  const now=await host.call({action:'sound'},{signal}),through=now?.output?` through ${now.output}`:'';
  const settings=async()=>{if(typeof openSettings!=='function')return false;try{await openSettings(PAGES.sound[0]);return true;}catch{return false;}};
  const done=(message,extra={})=>({message,kind:'system',evidence:readBack('verified'),...extra});
  if(!now?.present)return done('Windows can’t find any speakers or headphones. Plug them in or switch them on, and the sound starts by itself.');
  const {level,muted}=now.volume||{};if(!Number.isInteger(level))throw new Error('Windows didn’t report the sound level.');
  if(muted||level<QUIET_BELOW){
    const data=level<QUIET_BELOW?await host.call({action:'volume',level:HEARD_AT},{signal}):await host.call({action:'mute',muted:false},{signal});
    const at=data?.volume?.level;if(data?.volume?.muted||!Number.isInteger(at))throw new Error('Windows didn’t turn the sound back on.');
    return done(`${muted?'The sound was muted':level?`The volume was only ${level}%`:'The volume was all the way down'}. It’s ${muted?'back on':'up now'}, at ${at}%${through}.`,
      {undo:level<QUIET_BELOW&&!muted?{type:'system',control:'volume-set',level}:{type:'system',control:'mute'}});
  }
  const others=(Array.isArray(now.others)?now.others:[]).filter(n=>typeof n==='string').slice(0,3);
  // Null means Windows didn't say, so Talby doesn't either.
  const quiet=now.playing===false?', but nothing is playing right now':'';
  if(now.playing===true||others.length){
    const opened=others.length?await settings():false;
    const where=now.playing===true?`Sound is playing right now${through||' on this PC'}, at ${level}%.`:`Sound is on${through}, at ${level}%${quiet}.`;
    return done(where+(others.length?` If you expected it from ${others.length>1?others.slice(0,-1).join(', ')+' or '+others.at(-1):others[0]}, ${opened?'pick it in the sound settings I opened':'say “Open sound settings” and pick it there'}.`:now.playing===true?' If you hear nothing, check the speakers’ own volume and cable.':''));
  }
  return done(`Sound is on${through}, at ${level}%${quiet}. The app or video may be paused, or muted on its own.`);
}

async function runSystemAction(action,{host,openSettings,setRadio,waitForLock,signal,remembered,diskSpace,pcInfo}={}){
  const a=validateSystemStep(action);
  if(a.control==='settings'){
    const [uri,name]=PAGES[a.page];
    if(typeof openSettings!=='function')throw new Error('Windows settings are unavailable.');
    await openSettings(uri);
    return {message:a.page==='home'?'Opened Windows Settings.':a.page==='airplane'?'Opened Airplane mode in Windows Settings. Windows doesn’t let apps flip it, so use the switch at the top.':a.page==='battery-saver'?'Opened Power & battery in Windows Settings. Turn on “Energy saver” (Battery saver) there; it also shows how long the battery should last.':a.page==='battery-use'?'Opened Battery usage in Windows Settings. It lists which apps used the most battery, over 24 hours or 7 days.':a.page==='pointer'?'Opened Mouse pointer and touch in Windows Settings. Drag “Size” to make the pointer bigger, or pick a colour that’s easier to see.':a.page==='magnifier'?'Opened Magnifier in Windows Settings. Switch it on there, or press Windows key + plus sign any time (Windows key + Esc turns it off).':a.page==='narrator'?'Opened Narrator in Windows Settings. Switch it on there, or press Windows key + Ctrl + Enter any time to turn it on or off.':a.page==='contrast'?'Opened Contrast themes in Windows Settings. Pick a theme and press Apply; Left Alt + Left Shift + Print Screen turns it on or off.':a.page==='display-advanced'?'Opened Advanced display in Windows Settings. Choose the refresh rate there; a higher one makes motion smoother.':a.page==='hdr'?'Opened HDR in Windows Settings. Switch on “Use HDR” if your screen supports it.':a.page==='sound-output'?'Opened Sound in Windows Settings. Choose where to play sound under “Output”, and test your microphone under “Input”.':a.page==='driver-updates'?'Opened Optional updates in Windows Settings. Open “Driver updates” to see the drivers Windows offers.':a.page==='wifi-networks'?'Opened Wi-Fi in Windows Settings. Use “Manage known networks” to forget a network, or a network’s properties to see its password.':a.page==='network-reset'?'Opened Advanced network settings in Windows Settings. “Network reset” is at the bottom. It reinstalls your network adapters and restarts the PC, so save your work first.':a.page==='security'?'Opened Windows Security in Windows Settings. Open “Virus & threat protection” to run a quick scan, or “Firewall & network protection” to check the firewall.':a.page==='sign-in'?'Opened Sign-in options in Windows Settings. Change your password, set a PIN or set up Windows Hello there.':a.page==='other-users'?'Opened Other users in Windows Settings. Choose “Add account” to add a person to this PC.':a.page==='clipboard'?'Opened Clipboard in Windows Settings. Switch on clipboard history, or sync it across your devices there.':a.page==='backup'?'Opened Windows Backup in Windows Settings. Back up your folders, apps and settings to OneDrive there.':a.page==='game-bar'?'Opened Game Bar in Windows Settings. Turn it on there; Windows key + G opens it and Windows key + Alt + G records the last 30 seconds.':a.page==='screen-record'?'Opened the Snipping Tool screen recorder. Drag over the part of the screen to record and press Start; when you stop, Snipping Tool saves the video to Videos > Screen Recordings (unless you turned auto-save off there).':a.page==='hotspot'?'Opened Mobile hotspot in Windows Settings. Windows doesn’t let apps switch it, so use the switch at the top; the network name and password are shown there.':a.page==='hidden-files'?'Opened File Explorer options in Windows Settings. Turn on “Show hidden and system files” or “Show file extensions” there.':a.page==='uninstall'?'Opened Installed apps in Windows Settings. Find the app, click ⋯ next to it, then Uninstall. Windows asks you to confirm, so nothing is removed by accident.':a.page==='startup'?'Opened Startup apps in Windows Settings. Switch off the apps you don’t need when Windows starts; the “Impact” column shows which slow it down most.':a.page==='temp-files'?'Opened Storage in Windows Settings. Choose “Temporary files”, tick what to remove, then “Remove files”.':`Opened ${name} in Windows Settings.`,kind:'system',evidence:{state:'handoff',method:'system-settings-uri'}};
  }
  if(a.control==='keyboard'){
    const [layout,name]=KEYBOARDS[a.language];
    if(typeof remembered==='function')remembered=await remembered().catch(()=>null);
    // The keyboard belongs to the app the person was typing in, not to Talby.
    const data=await host.call({action:'keyboard',layout,...(remembered?{target:{handle:remembered.handle,pid:remembered.pid}}:{})},{signal});
    // Friendly app name: "in Notepad", not the raw process name "in notepad".
    const app=data?.window?.app?` in ${require('./window-control.cjs').labelFor(data.window.app)}`:'';
    return data?.verified?{message:`Keyboard switched to ${name}${app}.`,kind:'system',evidence:readBack('verified')}
      :{message:`Asked Windows to switch the keyboard to ${name}${app}, but couldn’t confirm it. Press Win + Space to switch it yourself.`,kind:'system',evidence:{state:'handoff',method:'system-read-back'}};
  }
  if(SETTINGS[a.control]){
    const [uri,name]=SETTINGS[a.control];
    // "Turn Bluetooth on": flip the radio itself and read it back; open Settings only when Windows can't.
    if(a.state==='restart'&&typeof setRadio==='function'){const again=await require('./radios.cjs').restartRadio(a.control==='wifi-settings'?'wifi':'bluetooth',{setRadio,signal,online:pcInfo?.online});if(again.message)return {message:again.message,kind:'system',evidence:readBack('verified')};if(typeof openSettings!=='function')throw new Error('Windows settings are unavailable.');await openSettings(uri);return {message:again.why,kind:'system',evidence:{state:'handoff',method:'system-settings-uri'}};}
    if(a.state&&typeof setRadio==='function'){
      const kind=a.control==='wifi-settings'?'wifi':'bluetooth',want=a.state==='on'?'On':'Off';
      let radio=null,why='';
      try{radio=await setRadio(kind,a.state,{signal});}catch(error){if(signal?.aborted)throw error;why=` Windows didn’t answer, so I opened ${name} settings instead.`;}
      if(radio?.found&&radio.state===want)return {...(radio.before&&radio.before!==want?{undo:{type:'system',control:a.control,state:a.state==='on'?'off':'on'}}:{}),message:radio.before===want?`${name} was already ${a.state}.`:`${name} is ${a.state}.`+(kind==='wifi'&&a.state==='off'?' Cloud AI and web lookups wait until it’s back on.':''),kind:'system',evidence:readBack('verified')};
      if(radio&&!radio.found)why=` This PC has no ${name} radio Talby can switch, so I opened ${name} settings.`;
      else if(radio)why=radio.access==='Allowed'?` Windows didn’t switch it (airplane mode or a policy may hold it), so I opened ${name} settings.`:` Windows doesn’t let apps switch ${name} on this PC (check Settings > Privacy & security > Radios), so I opened ${name} settings.`;
      if(typeof openSettings!=='function')throw new Error('Windows settings are unavailable.');
      await openSettings(uri);
      return {message:why.trim(),kind:'system',evidence:{state:'handoff',method:'system-settings-uri'}};
    }
    if(typeof openSettings!=='function')throw new Error('Windows settings are unavailable.');
    await openSettings(uri);
    return {message:a.control==='nightlight-settings'?`Opened ${name} settings. Windows doesn’t let apps flip ${name}, so use the switch there.`:`Opened ${name} settings.`,kind:'system',evidence:{state:'handoff',method:'system-settings-uri'}};
  }
  if(a.control==='state')return require('./pc-state.cjs').runPcState(a.what,{host,signal,run:pcInfo?.run||require('./pc-info.cjs').runTool,mine:pcInfo?.mine,bootedAt:pcInfo?.bootedAt,readRadio:(kind,options)=>setRadio(kind,'read',options)});
  if(require('./pc-info.cjs').INFO_CONTROLS.includes(a.control))return {...await require('./pc-info.cjs').runPcInfo(a.control,{signal,disk:diskSpace||readDiskSpace,...(a.control==='health'&&host?{busyApps:()=>host.call({action:'busy'},{signal})}:{}),...(pcInfo||{})}),kind:'system'};
  if(a.control==='tweak')return require('./windows-tweaks.cjs').runTweak(a,{host,signal});
  if(a.control==='check'){
    const run=pcInfo?.run||require('./pc-info.cjs').runTool;
    return require('./whats-wrong.cjs').runWrong(a.about,{host,run,signal,disk:diskSpace||readDiskSpace,downloads:pcInfo?.downloads,
      openPage:page=>runSystemAction({type:'system',control:'settings',page},{openSettings}),readUses:()=>require('./who-listens.cjs').readWhoUses('microphone-use',{run,signal,mine:pcInfo?.mine,bootedAt:pcInfo?.bootedAt})});
  }
  if(a.control==='caps-lock'){
    const data=await host.call({action:'caps-lock',state:a.state||'read'},{signal});
    const now=data?.on===true?'on':data?.on===false?'off':null,was=data?.before===true?'on':data?.before===false?'off':null;
    if(!now)throw new Error('Windows didn’t report Caps Lock.');
    if(!a.state)return {message:now==='on'?'Caps Lock is on, so letters come out in CAPITALS. Say “Turn off caps lock” to stop it.':'Caps Lock is off.',kind:'system',evidence:readBack('verified')};
    if(now!==a.state)return {message:`Asked Windows to turn Caps Lock ${a.state}, but it still reads ${now}. Press the Caps Lock key once.`,kind:'system',evidence:{state:'handoff',method:'system-read-back'}};
    return {message:was===now?`Caps Lock was already ${now}.`:`Caps Lock is ${now}.`,kind:'system',evidence:readBack('verified'),...(was&&was!==now?{undo:{type:'system',control:'caps-lock',state:was}}:{})};
  }
  if(a.control==='dark-mode'){
    const data=await host.call({action:'theme',dark:a.state==='on'},{signal});
    const now=data?.dark===true?'on':'off',was=data?.before===true?'on':data?.before===false?'off':null;
    return {message:was===now?`Dark mode was already ${now}.`:`Dark mode is ${now}.`+(now==='on'?' Say “Light mode” to switch back.':''),kind:'system',evidence:readBack('verified'),...(was&&was!==now?{undo:{type:'system',control:'dark-mode',state:was}}:{})};
  }
  if(a.control==='disk'){const info=await (diskSpace||readDiskSpace)();return {message:diskMessage(info),kind:'system',evidence:readBack('verified')};}
  if(a.control==='battery'){const data=await host.call({action:'status'},{signal});return {message:batteryMessage(data?.battery,a.minutes??null),kind:'system',evidence:readBack('verified')};}
  if(a.control==='screen-off'){await host.call({action:'screen-off'},{signal});return {message:'Turned the screen off. Move the mouse or press a key to wake it.',kind:'system',evidence:readBack('handoff')};}
  if(a.control==='lock'){
    const locked=typeof waitForLock==='function'?waitForLock(4000):Promise.resolve(false);
    await host.call({action:'lock'},{signal});
    return (await locked)?{message:'Locked your computer.',kind:'system',evidence:{state:'verified',method:'system-lock-event'}}
      :{message:'Asked Windows to lock the computer. Talby did not see the lock screen confirm it.',kind:'system',evidence:{state:'handoff',method:'system-lock-event'}};
  }
  if(a.control==='mute'||a.control==='unmute'){
    const data=await host.call({action:'mute',muted:a.control==='mute'},{signal});
    const was=data?.before?.muted;
    return {message:a.control==='mute'?'Sound is muted.':`Sound is on at ${data.volume.level}%.`,kind:'system',evidence:readBack('verified'),...(typeof was==='boolean'&&was!==(a.control==='mute')?{undo:{type:'system',control:was?'mute':'unmute'}}:{})};
  }
  if(a.control==='app-volume')return require('./app-volume.cjs').runAppVolume(a,{host,signal});
  if(a.control==='sound-device')return require('./sound-device.cjs').runSoundDevice(a,{host,signal,openSettings});
  if(a.control==='sound-check')return checkSound({host,openSettings,signal});
  const [what,how]=a.control.split('-');const packet={action:what};
  if(how==='set')packet.level=a.level;else packet.delta=(how==='up'?1:-1)*(a.step||DEFAULT_STEP);
  const data=await host.call(packet,{signal});
  if(what==='volume'){
    const level=data.volume.level,before=data.before?.level;
    const edge=how!=='set'&&before===level?(level===100?' It was already at the maximum.':level===0?' It was already at zero.':''):'';
    return {message:`Volume is at ${level}%.${edge}`,kind:'system',evidence:readBack('verified'),...(Number.isInteger(before)&&before!==level?{undo:{type:'system',control:'volume-set',level:before}}:{})};
  }
  const level=data.brightness,before=data.before;
  const edge=how!=='set'&&before===level?(level>=100?' It was already at the maximum.':level<=0?' It was already at the lowest level.':''):'';
  return {message:`Screen brightness is at ${level}%.${edge}`,kind:'system',evidence:readBack('verified'),...(Number.isInteger(before)&&before!==level?{undo:{type:'system',control:'brightness-set',level:before}}:{})};
}

function describeControl(action){
  const a=validateSystemStep(action);
  if(a.control==='app-volume')return require('./app-volume.cjs').describeAppVolume(a);
  if(a.control==='sound-device')return require('./sound-device.cjs').describeSoundDevice(a);
  if(a.control==='tweak')return require('./windows-tweaks.cjs').describeTweak(a);
  if(a.control==='check')return require('./whats-wrong.cjs').describeWrong(a);
  if(a.control==='state')return 'Read '+require('./pc-state.cjs').LABELS[a.what];
  const labels={'volume-set':`Set the volume to ${a.level}%`,'volume-up':`Turn the volume up ${a.step||DEFAULT_STEP}%`,'volume-down':`Turn the volume down ${a.step||DEFAULT_STEP}%`,mute:'Mute the sound',unmute:'Unmute the sound','sound-check':'Find out why there is no sound, and turn it on if it is muted or very low','brightness-set':`Set screen brightness to ${a.level}%`,'brightness-up':`Raise brightness ${a.step||DEFAULT_STEP}%`,'brightness-down':`Lower brightness ${a.step||DEFAULT_STEP}%`,disk:'Check how much disk space is free','dark-mode':`Switch dark mode ${a.state}`,memory:'Check memory (RAM)','windows-version':'Check the Windows version',ip:'Show this PC’s network address','computer-name':'Show the PC’s name',uptime:'Check how long the PC has been on',cpu:'Check the processor',internet:'Test the internet connection',health:'Check why the PC is slow',architecture:'Check whether Windows is 64-bit',mac:'Read the MAC address',gpu:'Read the graphics card','battery-health':'Check battery health',screen:'Read the screen resolution',username:'Read the Windows user name','caps-lock':a.state?`Turn Caps Lock ${a.state}`:'Check Caps Lock','screen-off':'Turn the screen off','keep-awake':a.minutes?`Keep the PC awake for ${a.minutes} minutes`:'Let the PC sleep again',battery:'Check the battery',lock:'Lock the computer',keyboard:`Switch the keyboard to ${KEYBOARDS[a.language]?.[1]}`,settings:a.page==='screen-record'?'Open the Snipping Tool screen recorder':`Open ${PAGES[a.page]?.[1]} in Windows Settings`,'wifi-settings':a.state?`Turn Wi-Fi ${a.state}`:'Open Wi-Fi settings','bluetooth-settings':a.state?`Turn Bluetooth ${a.state}`:'Open Bluetooth settings','nightlight-settings':'Open Night light settings'};
  return labels[a.control];
}

module.exports={CONTROLS,SETTINGS,PAGES,KEYBOARDS,parseSystemCommand,validateSystemStep,SystemHost,runSystemAction,describeControl,batteryMessage,diskMessage,readDiskSpace,batteryNeed};
