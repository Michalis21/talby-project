'use strict';
// Narrow, single-intent requests. Controls are resolved again before every action.
const numbers=['zero','one','two','three','four','five','six','seven','eight'];
function workflow(goal){
  const header=String(goal).replace(/^(?:(?:can|could|would) you |please )+/i,'').replace(/^(?:in (?:microsoft )?excel,? )/i,'').replace(/,? (?:and then|then) /i,' and ');
  if(/^(?:make (?:the )?(?:first|header|top) row bold and freeze it|(?:bold and freeze|freeze and bold) (?:the )?(?:first|header|top) row|bold (?:the )?(?:first|header|top) row and freeze it|freeze (?:the )?(?:first|header|top) row and make it bold)[.!?]?$/i.test(header))
    return {kind:'header'};
  const browser=/^(?:please )?(?:make|set) (?:google )?(chrome|firefox|edge) (?:as )?(?:my |the )?default browser[.!]?$/i.exec(goal);
  if(browser)return {kind:'browser',name:({chrome:'Google Chrome',edge:'Microsoft Edge',firefox:'Firefox'})[browser[1].toLowerCase()]};
  const wifi=/^(?:please )?connect to (?:the )?([\w-]+(?: [\w-]+){0,3}) (?:wi-fi )?network[.!]?$/i.exec(goal);
  if(wifi&&!/\b(any|open|public|nearest|available|best|free|strongest|and|or)\b/i.test(wifi[1]))return {kind:'wifi',name:wifi[1]};
  const filter=/^(?:please )?(?:only show|show only) (?:the )?rows where (?:the )?([\w -]{1,35}) is ([\w -]{1,40})[.!]?$/i.exec(goal);
  if(filter&&!/\b(and|then|or|not)\b/i.test(goal))return {kind:'filter',column:filter[1],value:filter[2]};
  const commit=/^(?:please )?commit (?:my |the |staged )?changes with (?:the )?message[: ]+["“]?([^"\r\n”]{1,120})["”]?$/i.exec(goal);
  if(commit&&commit[1].trim()&&!/\b(?:then|and push|and sync)\b/i.test(commit[1]))return {kind:'commit',message:commit[1].trim()};
  const table=/^(?:please )?book a table for ([1-8]|one|two|three|four|five|six|seven|eight) tonight at ([1-9]|1[01])(?::([0-5]\d))?(?: ?pm)?[.!]?$/i.exec(goal);
  if(table)return {kind:'table',party:Number(table[1])||numbers.indexOf(table[1].toLowerCase()),time:table[2]+':'+(table[3]||'00')+' PM'};
  const play=/^(?:play|αναπαραγωγή) (?:some )?([\w -]{2,45}) on youtube[.!]?$/i.exec(goal);
  if(play&&!/\b(?:and|then|or)\b/i.test(goal))return {kind:'play',query:play[1]};
}
const eq=(a,b)=>a?.trim().toLowerCase()===b.toLowerCase();
// Windows supplies a flat sequence of UI labels. Match full words, including
// punctuation, so "Paid" never matches "Unpaid" or a different amount.
const includesLabel=(text,label)=>(' '+String(text||'').replace(/\s+/g,' ').toLowerCase()+' ').includes(' '+label.toLowerCase()+' ');
const unique=(items,p)=>{const matches=items.filter(p);return matches.length===1?matches[0]:null;};
function playerClock(items){
  // The accessibility tree can omit zero units, or present a compact slider.
  const samples=new Map();
  for(const {name} of items){
    // Localized player controls are input only. Talby's replies remain English.
    const normalized=String(name).toLowerCase().replace(/ώρ(?:α|ες)/gu,'hours')
      .replace(/λεπτ(?:ά|ό)(?= |$)/gu,'minutes')
      .replace(/δευτερόλεπτ[οα]/gu,'seconds').replace(/ από /gu,' of ');
    const words=/^(?:(\d+) hours? )?(?:(\d+) minutes? )?(?:(\d+) seconds? )?of (\d+ .+)$/i.exec(normalized);
    const compact=/^(?:(\d+):)?(\d{1,2}):([0-5]\d)\s*(?:\/|of)\s*((?:\d+:)?\d{1,2}:[0-5]\d)$/i.exec(name);
    const m=words||compact;
    if(!m||!m.slice(1,4).some(Boolean))continue;
    const elapsed=3600*Number(m[1]||0)+60*Number(m[2]||0)+Number(m[3]||0);
    samples.set(elapsed+'|'+m[4],{elapsed,duration:m[4]});
  }
  if(samples.size===1)return samples.values().next().value;
  if(samples.size>1)return {ambiguous:true};
}
function nextAction(task,frame,text,moves,observation=null){
  if(text==null)return null;
  const {items,window:w}=frame,app=w?.app?.replace(/\.exe$/i,'').toLowerCase(),title=w?.title||'';
  const find=name=>unique(items,i=>eq(i.name,name));
  const click=item=>item?{do:'click',want:item}:null;
  const has=name=>includesLabel(text,name);
  const n=moves.length;
  const labels=String(text).split(/\r?\n/).map(s=>s.trim());
  const selected=i=>i&&['on','selected'].includes(i.state);
  const visited=name=>moves.some(m=>eq(m.name,name));
  if(task.kind==='header'&&app==='excel'){
    // Excel hides Home's Bold toggle when View opens. Carry its observed
    // state only while the same selected row and worksheet stay visible.
    const row=find('Row 1'),toggle=find('Bold');
    const sheets=items.filter(i=>i.kind==='TabItem'&&selected(i)&&/^Sheet\d+$/i.test(i.name));
    const key=selected(row)&&row.ref&&sheets.length===1&&sheets[0].ref?
      JSON.stringify([w.pid,w.started,w.handle,w.title,sheets[0].ref,sheets[0].name,row.ref]):null;
    if(observation?.key&&observation.key!==key){observation.changed=true;return null;}
    if(observation?.changed)return null;
    if(observation&&key)observation.key=key;
    const both=labels.some(l=>/^(?:header|first|top) row (?:is )?(?:bold and frozen|frozen and bold)[.!]?$/i.test(l));
    const negative=labels.some(l=>/^(?:header|first|top) row (?:is )?(?:not bold|not frozen|unfrozen)[.!]?$/i.test(l));
    const explicit=both||labels.some(l=>/^(?:header|first|top) row (?:is )?bold[.!]?$/i.test(l));
    const current=selected(row)&&selected(toggle);
    if(observation&&key&&(toggle||explicit||negative))observation.bold=Boolean(!negative&&(current||explicit));
    const bold=!negative&&(explicit||current||key&&observation?.bold);
    const frozen=!negative&&(both||labels.some(l=>/^(?:header|first|top) row (?:is )?frozen[.!]?$/i.test(l))||selected(find('Freeze Top Row')));
    if(n&&row?.state==='off')return null;
    if(bold&&frozen)return {proof:'Header row bold and frozen'};
    if(!n)return click(find('Row 1'));
    if(!visited('Bold')&&!selected(find('Bold'))&&!bold&&!visited('View'))return click(find('Bold'));
    if(frozen||visited('Freeze Top Row')||find('Unfreeze Panes'))return null;
    for(const name of ['View','Freeze Panes','Freeze Top Row']){
      if(!visited(name)&&find(name)&&!selected(find(name)))return click(find(name));
    }
    return null;
  }
  if(['browser','wifi'].includes(task.kind)&&(app==='systemsettings'||(app==='applicationframehost'&&title==='Settings'))){
    const browser=task.kind==='browser',name=task.name;
    const proof=browser?['Default browser: '+name,name+' is your default browser']:
      ['Connected to '+name,name+', Connected',name+', Connected, secured'];
    const confirmed=proof.find(p=>labels.some(l=>browser?eq(l,p):l===p));
    if(confirmed)return {proof:confirmed};
    const finish=browser?'Set default':'Connect';
    const direct='Make '+name+' your default browser';
    if(browser&&visited(direct))return null;
    if(browser&&find(name)){
      const button=unique(items,i=>i.kind==='Button'&&eq(i.name,direct));
      if(button)return click(button);
    }
    if(visited(finish))return null;
    if(visited(name)){
      const target=find(finish);
      if(!target||target.kind!=='Button'||items.some(i=>i.kind==='Edit'&&/password|security key/i.test(i.name)))return null;
      return click(target);
    }
    const target=unique(items,i=>browser?eq(i.name,name):i.name===name);
    const path=browser?['Apps','Default apps']:['Network & internet','Wi-Fi'];
    if(target&&visited(path[1]))return click(target);
    for(const section of path)if(!visited(section)&&find(section)&&!selected(find(section)))return click(find(section));
    return null;
  }
  if(task.kind==='filter'&&app==='excel'){
    const {column,value}=task;
    const proof=[column+': '+value+' only','Filtered by '+column+': '+value,'Filter applied: '+column+' equals '+value].find(label=>
      items.some(i=>eq(i.name,label)&&i.state==='selected')||String(text).split(/\r?\n/).some(line=>eq(line,label)));
    if(proof)return {proof};
    if(n>=4&&eq(moves.at(-1).name,'OK')){
      // Some dialogs acknowledge the operation instead of repeating its values.
      // Require the complete selection chain and a newly dismissed dialog.
      const path=moves.filter(m=>m.kind!=='CheckBox'||!/^\(?select all\)?$/i.test(m.name));
      const applied=path.length===5&&['Data','Filter',column,value,'OK'].every((name,i)=>
        path[i].do==='click'&&eq(path[i].name,name));
      const closed=!items.some(i=>eq(i.name,'OK')||eq(i.name,value)||i.kind==='CheckBox');
      const ack=String(text).trim();
      if(applied&&closed&&/^(?:ok|apply|filter) (?:done|completed|applied)[.!]?$/i.test(ack))
        return {proof:ack,acknowledged:true};
      return null;
    }
    const all=unique(items,i=>i.kind==='CheckBox'&&/^\(?select all\)?$/i.test(i.name));
    const options=items.filter(i=>i.kind==='CheckBox'&&i!==all);
    if(n===3&&all?.state==='on'&&options.some(i=>eq(i.name,value))&&options.every(i=>i.state==='on'))return click(all);
    const index=n-Number(moves.some(m=>m.kind==='CheckBox'&&/^\(?select all\)?$/i.test(m.name)));
    if(index===4&&options.length&&!options.every(i=>i.state===(eq(i.name,value)?'on':'off')))return null;
    if(index>4)return null;
    const target=find(['Data','Filter',column,value,'OK'][index]);
    if(!target||target.state==='on'||target.state==='selected'||/cell|edit/i.test(target.kind)||
      (index===3&&items.some(i=>i.kind==='CheckBox'&&i.state==='on')))return null;
    return click(target);
  }
  if(task.kind==='commit'&&app==='code'&&/visual studio code/i.test(title)){
    const field=unique(items,i=>i.kind==='Edit'&&/^(?:commit message|message(?: \(.*\)(?:, Use Alt\+F1.*)?)?)$/i.test(i.name));
    const source=unique(items,i=>i.kind==='TabItem'&&/^Source Control(?: \([^)]*\))?(?: - \d+ pending changes?)?(?: Source Control\b.*)?$/i.test(i.name));
    if(!n&&!field&&source&&source.state!=='selected')return click(source);
    const offset=Number(moves[0]?.kind==='TabItem');
    const staged=items.findIndex(i=>i.kind==='TreeItem'&&eq(i.name,'Staged Changes'));
    const indexed=staged>=0&&items[staged+1]?.kind==='TreeItem'&&/, Index (Added|Modified|Deleted|Renamed|Copied)$/i.test(items[staged+1].name);
    if(!field||(!indexed&&!items.some(i=>/^staged changes\s*[\[(]?[1-9]\d*[\])]?\s*$/i.test(i.name))))return null;
    const labels=String(text).split(/\r?\n/);
    const row=labels.indexOf('Source Control Input');
    if(row>=0){
      const label=labels[row+1],value=labels[row+2];
      if(labels.lastIndexOf('Source Control Input')!==row||!label?.startsWith(field.name))return null;
      // UIA lists the value between the editor and its next sibling. A
      // different value is user work, even if it contains the requested text.
      if(value!==task.message&&!/^(?:Generate Commit Message|\$\(check\) Commit|Commit)$/.test(value||''))return null;
    }
    if(n===offset)return click(field);
    // Do not append a message to existing work or type it twice after a retry.
    if(field.value!=null&&String(field.value).length&&field.value!==task.message)return null;
    if(n===offset+1&&field.state==='focused'&&field.ref===moves[offset].ref&&!field.value&&!has(task.message))return {do:'type',text:task.message};
    if((n===offset+1||n===offset+2)&&labels.some((name,i)=>(name===field.name||
      field.name.length===80&&name.startsWith(field.name))&&labels[i+1]===task.message)&&field.ref===moves[offset].ref)
      return click(find('Commit'));
  }
  if(task.kind==='table'&&/^(chrome|msedge|firefox)$/.test(app)&&/opentable/i.test(title)){
    const party=task.party+(task.party===1?' person':' people');
    if(!n)return click(find(party));
    if(n===1)return click(find(task.time));
    if(n===2){
      const final=find('Complete reservation');
      if(!final)return null;
      if(['Today','Tonight'].some(day=>has([day,party,task.time].join(' '))||
        has([party,day,task.time].join(' '))||has([day,task.time,party].join(' '))))return click(final);
      // A controls-only review page needs an explicit check by the user.
      // Never dispatch it until the reservation summary is readable too.
      if(!String(text).trim()&&final.kind==='Button'&&
        eq(moves[0].name,party)&&eq(moves[1].name,task.time)&&!find(party)&&!find(task.time))
        return {...click(final),needsSummary:true};
    }
  }
  if(task.kind==='play'&&/^(chrome|msedge|firefox)$/.test(app)&&/youtube/i.test(title)){
    const terms=task.query.toLowerCase().split(/\s+/).filter((t,i,a)=>t!=='music'||a[i-1]==='no');
    if(!terms.length)terms.push('music');
    const match=s=>terms.every(t=>s.toLowerCase().split(/\W+/).includes(t));
    const ad=items.some(i=>/^(?:skip ad|visit advertiser|παράλειψη διαφήμισης|επίσκεψη διαφημιζομένου)/iu.test(i.name)||
      i.kind==='Slider'&&i.disabled===true)||
      items.some((i,index)=>/^(?:my ad center|κέντρο διαφημίσεών μου)/iu.test(i.name)&&
        items.slice(index+1,index+12).some(x=>/^(?:pause|play|παύση|αναπαραγωγή) (?:\(k\)|keyboard shortcut k|συντόμευση πληκτρολογίου k)$/iu.test(x.name)));
    const clock=playerClock(items);
    if(ad||clock?.ambiguous)return null;
    const atStart=clock?.elapsed===0;
    const playButton=i=>i.kind==='Button'&&/^(?:play|αναπαραγωγή) (?:\(k\)|keyboard shortcut k|συντόμευση πληκτρολογίου k)$/i.test(i.name);
    if(match(title)&&items.some(i=>i.kind==='Button'&&/^(?:pause|παύση)(?: \(k\)| keyboard shortcut k| συντόμευση πληκτρολογίου k)?$/i.test(i.name))&&!ad&&!atStart)return {proof:title};
    if(match(title)&&!items.some(i=>/^skip ad/i.test(i.name))&&!moves.some(playButton)){
      const play=unique(items,playButton);
      if(play)return click(play);
    }
    if(moves.some(playButton))return null;
    const field=unique(items,i=>/^(Edit|ComboBox)$/.test(i.kind)&&/^(?:search(?: youtube)?|αναζήτηση)$/iu.test(i.name));
    const result=i=>/^(Hyperlink|Link|Button)$/.test(i.kind)&&match(i.name)&&
      !/\b(ad|sponsored|promoted|playlist|subscribe|remove|delete|share|download|queue|save)\b/i.test(i.name)&&
      (i.kind!=='Button'||/\b\d+\s*(?:hours?|minutes?|mins?)\b|\d+:\d\d/i.test(i.name));
    // Reuse a matching search page without overwriting the user's query.
    if(!n&&eq(title.split(' - YouTube')[0],task.query)){
      const video=items.find(i=>i.kind==='Hyperlink'&&result(i)&&/\b\d+\s*(?:hours?|minutes?|mins?)\b|\d+:\d\d/i.test(i.name));
      if(video)return click(video);
    }
    if(moves[0]?.kind==='Hyperlink')return null;
    // Search can open a list of suggestions with no accessible text field.
    // Select only a unique matching video, then still require player evidence.
    if(n===1&&moves[0].kind==='Button'&&!field)return click(unique(items,result));
    if(n>=2&&moves[0].kind==='Button'&&moves[1].kind==='Button')return null;
    const index=n-Number(moves[0]?.kind==='Button');
    if(!index)return click(field||(!n&&unique(items,i=>i.kind==='Button'&&/^(?:Search|Αναζήτηση)$/iu.test(i.name))));
    if(index>=1&&index<=3){
      if(field?.state!=='focused'||field.ref!==moves[n-index].ref)return null;
      return index===1?{do:'key',combo:'ctrl+a'}:index===2?{do:'type',text:task.query}:{do:'key',combo:'enter'};
    }
    if(index===4)return click(items.find(result));
  }
  return null;
}
module.exports={workflow,nextAction,playerClock};
