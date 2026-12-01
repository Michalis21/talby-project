'use strict';

const definitions={
  calculator:{name:'Calculator',file:'calc.exe',selector:'system',processes:['calculator','calculatorapp'],aliases:['calc','αριθμομηχανη']},
  notepad:{name:'Notepad',file:'notepad.exe',selector:'system',aliases:['σημειωματαριο']},
  explorer:{name:'File Explorer',file:'explorer.exe',selector:'shell',aliases:['αρχεια']},
  chrome:{name:'Chrome',file:'chrome.exe',selector:'chrome',aliases:['google chrome','browser']},
  spotify:{name:'Spotify',file:'spotify.exe',selector:'spotify',aliases:['σποτιφαι','σποτιφι']},
  word:{name:'Microsoft Word',file:'winword.exe',selector:'registered',aliases:['γουορντ']},
  excel:{name:'Microsoft Excel',file:'excel.exe',selector:'registered',aliases:['εξελ']},
  powerpoint:{name:'Microsoft PowerPoint',file:'powerpnt.exe',selector:'registered',aliases:['power point','παουερποιντ']},
  edge:{name:'Microsoft Edge',file:'msedge.exe',selector:'registered'},
  paint:{name:'Paint',file:'mspaint.exe',selector:'package-with-system-fallback',processes:['paint'],aliases:['microsoft paint','ζωγραφικη']},
  minecraft:{name:'Minecraft for Windows',file:'minecraft.windows.exe',selector:'package'},
  'minecraft-launcher':{name:'Minecraft Launcher',file:'minecraft.exe',selector:'package',processes:['minecraftlauncher'],aliases:['minecraft']}
};

const fold=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const apps=Object.freeze(Object.fromEntries(Object.entries(definitions).map(([key,app])=>[key,Object.freeze({
  name:app.name,
  file:app.file,
  selector:app.selector,
  processes:Object.freeze([app.file.slice(0,-4),...(app.processes||[])]),
  aliases:Object.freeze([key,fold(app.name),...(app.aliases||[])])
})])));
const appNames=Object.freeze(Object.fromEntries(Object.entries(apps).map(([key,app])=>[key,app.name])));
const aliases=new Map(Object.entries(apps).flatMap(([key,app])=>app.aliases.map(alias=>[alias,key])));

function appKey(label){return aliases.get(fold(label))||null;}
function appMatchesProcess(key,processName){
  if(!Object.hasOwn(apps,key)||typeof processName!=='string')return false;
  return apps[key].processes.includes(fold(processName).replace(/\.exe$/i,''));
}

module.exports={apps,appNames,appKey,appMatchesProcess};
