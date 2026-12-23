'use strict';
// "Are my headphones connected?", "How much battery do my headphones have?", "Mouse battery" (CAT-A416). Windows shows
// this two pages deep, one device at a time. Signature: one answer says whether they are on, how much battery is left,
// and where the sound really goes, because "connected" and "playing" are not the same thing. Only looks; changes nothing.
const EAR='(?:head ?phones?|head ?sets?|ear ?phones?|ear ?buds?|air ?pods?(?: pro| max)?|buds)',THING='(?:mouse|keyboard|controller|gamepad|pen|speaker)';
const BT='(?:bluetooth|wireless)',ANY=`(?:${BT} )?(?:${EAR}|${THING}|devices?)`,NOW='(?: (?:right )?now| at the moment| left)*';
const EAR_RE=new RegExp(`\\b${EAR}\\b`,'i');
const ASKS=[
  new RegExp(`^(?:are|is) (?:${BT} )?(?:${EAR}|${THING}) (?:connected|paired|on|there|plugged in|still connected)(?: to (?:computer|pc|laptop))?${NOW}$|^(?:did|do) (?:${EAR}|${THING}) (?:connect|disconnect)$`),
  new RegExp(`^how (?:much|full) (?:battery|charge|power|juice) (?:do|does|is left (?:on|in)|is in|is on|have) (?:${ANY})(?: (?:have|has|got))?${NOW}$|^how (?:much|full) (?:battery|charge) is left (?:on|in) ${ANY}$|^(?:what(?:'s| is) |check )?(?:battery (?:level |percentage |life )?(?:of|on|for|in) )${ANY}${NOW}$|^(?:what(?:'s| is) |check |show )?${ANY}(?:'s?|s')? battery(?: level| percentage| life)?${NOW}$|^(?:is|are) ${ANY}(?: battery)? (?:low|charged|empty|dying|running low|low on battery)$|^how charged (?:is|are) ${ANY}$|^do ${ANY} need charging$`),
  new RegExp(`^(?:what|which) (?:${BT} )?(?:devices? )?(?:is|are|do i have) (?:connected|paired|on)(?: (?:over|via|with|by|to|through) (?:${BT}|pc|computer|laptop))?${NOW}$|^what(?:'s| is) (?:connected|paired|on) (?:over|via|with|by|to|through) bluetooth${NOW}$|^(?:show|list)(?: me)? (?:${BT}|connected|paired) devices$|^(?:what|which) bluetooth (?:devices|things) (?:do i have|are there)(?: connected)?${NOW}$|^(?:is )?anything connected (?:over|via|to) bluetooth$`)
];
// s: the folded request with "my/the/this" already removed (see system-controls.cjs).
function parseNearby(s){
  const at=ASKS.findIndex(re=>re.test(s));if(at<0)return null;
  return {type:'system',control:'state',what:EAR_RE.test(s)?'headphones':'bluetooth-devices'};
}
// Windows' own device list. Two documented properties: connected right now, and the battery the device reports.
const CONNECTED='{83DA6326-97A6-4088-9453-A1923F573B29} 15',BATTERY='{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2';
const SCRIPT=`$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$d=@(Get-PnpDevice -PresentOnly|Where-Object{$_.InstanceId -match '^BTH(ENUM|LE|LEDEVICE|HFENUM)\\\\'})
$out=@()
if($d.Count){
$p=@{};foreach($x in @(Get-PnpDeviceProperty -InstanceId @($d.InstanceId) -KeyName '${CONNECTED}','${BATTERY}')){if($x.Type -ne 'Empty'){$p[$x.InstanceId+'|'+$x.KeyName]=$x.Data}}
$out=@($d|ForEach-Object{@{id=$_.InstanceId;name=$_.FriendlyName;on=$p[$_.InstanceId+'|${CONNECTED}'];battery=$p[$_.InstanceId+'|${BATTERY}']}})
}
[Console]::Out.Write((ConvertTo-Json -Compress -InputObject @{devices=$out}))`;
// One pair of headphones is several entries in that list; their address holds them together.
function groupDevices(out){
  let data;try{data=JSON.parse(String(out).trim());}catch{return null;}
  if(!Array.isArray(data?.devices))return null;
  const found=new Map();
  for(const d of data.devices){
    const address=String(d?.id||'').toUpperCase().match(/[0-9A-F]{12}/g)?.filter(a=>a!=='00805F9B34FB').at(-1);if(!address)continue;
    const one=found.get(address)||{name:'',on:false,battery:null},own=/\\DEV_/i.test(d.id);
    if(typeof d.name==='string'&&d.name.trim()&&(own||!one.name))one.name=d.name.trim().replace(/ (?:hands-?free(?: ag)?(?: audio)?|stereo|avrcp transport|a2dp snk)$/i,'').slice(0,60);
    if(d.on===true)one.on=true;if(Number.isInteger(d.battery)&&d.battery>=0&&d.battery<=100)one.battery=d.battery;
    found.set(address,one);
  }
  return [...found.values()].filter(d=>d.name&&!/^(?:bluetooth|microsoft bluetooth|generic|service discovery)/i.test(d.name));
}
const names=list=>list.length>1?list.slice(0,-1).join(', ')+' and '+list.at(-1):list[0];
const withBattery=d=>d.name+(d.battery===null?'':` (${d.battery}%)`);
const key=s=>String(s).toLowerCase().replace(/[^a-z0-9]+/g,'');
// outputs: where Windows can play sound now. devices: from groupDevices, or null when Windows didn't say.
function headphonesMessage(outputs,devices,isEar){
  const ears=outputs.filter(isEar),now=outputs.find(d=>d.current),known=(devices||[]).filter(d=>EAR_RE.test(d.name)||/\b(?:wh|wf)-|buds/i.test(d.name)||ears.some(e=>key(e.name).includes(key(d.name))));
  if(ears.length){
    const e=ears.find(d=>d.current)||ears[0],same=known.find(d=>key(e.name).includes(key(d.name))),name=same?.name||e.name,battery=same&&same.battery!==null?` ${same.battery<=20?'Only ':''}${same.battery}% battery ${same.battery<=20?'is ':''}left${same.battery<=20?', so charge them soon':''}.`:'';
    return (e.current?`Yes. Your sound plays through ${name}.`:`Yes, ${name} is connected, but the sound plays through ${now?.name||'something else'}. Say “Switch to my headphones”.`)+battery;
  }
  const off=known.filter(d=>!d.on);
  if(off.length)return `No. ${names(off.map(d=>d.name))} ${off.length>1?'are':'is'} paired with this PC but not connected. Switch ${off.length>1?'them':'it'} on, or take ${off.length>1?'them':'it'} out of the case.`;
  return `No, Windows doesn’t see any headphones right now.${now?` The sound plays through ${now.name}.`:''}`;
}
function devicesMessage(devices){
  if(!devices)return null;
  const on=devices.filter(d=>d.on),off=devices.filter(d=>!d.on);
  const cable=' Things on a cable or a USB receiver don’t show here.';
  if(!devices.length)return 'Nothing is paired with this PC over Bluetooth.'+cable;
  if(!on.length)return `Nothing is connected over Bluetooth right now. ${names(off.slice(0,4).map(d=>d.name))} ${off.length>1?'are':'is'} paired.`+cable;
  const low=on.filter(d=>d.battery!==null&&d.battery<=20);
  return `Connected over Bluetooth: ${names(on.map(withBattery))}.${low.length?` ${names(low.map(d=>d.name))} ${low.length>1?'need':'needs'} charging soon.`:on.every(d=>d.battery===null)?' Windows doesn’t get a battery level from '+(on.length>1?'them.':'it.'):''}`;
}
async function readNearby(what,{host,run,signal,isEar}){
  const list=run('WindowsPowerShell\\v1.0\\powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(SCRIPT,'utf16le').toString('base64')],{signal,timeout:8000}).then(groupDevices).catch(error=>{if(signal?.aborted)throw error;return null;});
  if(what==='bluetooth-devices')return devicesMessage(await list);
  const [sound,devices]=await Promise.all([host.call({action:'output'},{signal}),list]);
  return headphonesMessage(Array.isArray(sound?.devices)?sound.devices:[],devices,isEar);
}
module.exports={parseNearby,groupDevices,headphonesMessage,devicesMessage,readNearby,SCRIPT};
