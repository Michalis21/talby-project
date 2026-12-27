'use strict';
const {contextBridge,ipcRenderer,webFrame,webUtils}=require('electron');
const invoke=async(name,arg)=>{const r=await ipcRenderer.invoke(`talby:${name}`,arg);if(!r.ok)throw new Error(r.error);return r.data;};
// Maximized / full-screen / normal, for window.css. Set before first paint where possible.
ipcRenderer.on('talby:window-state',(_event,value)=>{if(['normal','maximized','fullscreen'].includes(value))document.documentElement.dataset.windowState=value;});
contextBridge.exposeInMainWorld('talby',Object.freeze({
  zoomFactor:()=>webFrame.getZoomFactor(),
  snapshot:()=>invoke('snapshot'), command:text=>invoke('command',text), submitCommand:text=>ipcRenderer.invoke('talby:command',text), activate:()=>invoke('activate'),
  voiceStop:()=>invoke('voice-stop'),
  connectWindows:()=>invoke('connect-windows'),clarificationResume:()=>invoke('clarification-resume'),pillView:value=>invoke('pill-view',value),responseVisible:value=>invoke('response-visible',value),
  voiceDevices:()=>invoke('voice-devices'),speech:value=>invoke('speech',value),
  voiceInputTest:value=>invoke('voice-input-test',value),
  voiceDiagnostics:action=>invoke('voice-diagnostics',action),
  updates:action=>invoke('updates',action),
  profile:value=>invoke('profile',value),
  feedback:value=>invoke('feedback',value),
  selfCheck:value=>invoke('self-check',value),
  voiceQueue:value=>invoke('voice-queue',value),
  voiceReview:action=>invoke('voice-review',action),
  access:value=>invoke('access',value),extensions:value=>invoke('extensions',value),
  workflows:action=>invoke('workflows',action),
  browser:value=>invoke('browser',value), desktop:value=>invoke('desktop',value),
  peek:text=>invoke('peek',text),taskbarPin:()=>invoke('taskbar-pin'),
  cancel:()=>invoke('cancel'), dismiss:()=>invoke('dismiss'), island:inside=>invoke('island',inside), subscribeGaze:callback=>{const fn=(_event,value)=>callback(value);ipcRenderer.on('talby:gaze',fn);return()=>ipcRenderer.removeListener('talby:gaze',fn);}, show:()=>invoke('show'),openLink:url=>invoke('open-link',url),reviewApproval:kind=>invoke('review-approval',kind),
  account:action=>invoke('account',action), memory:value=>invoke('memory',value), settings:value=>invoke('settings',value), notice:value=>invoke('notice',value), routeMode:value=>invoke('route-mode',value), intelligenceUsage:()=>invoke('intelligence-usage'), localEngine:value=>invoke('local-engine',value),freeAI:action=>invoke('free-ai',action), ownAI:value=>invoke('own-ai',value),cloudSetup:value=>invoke('cloud-setup',value),warm:()=>invoke('warm'),ready:text=>invoke('ready',text), foresee:text=>invoke('foresee',text),latency:()=>invoke('latency'), plan:value=>invoke('plan',value), wakeWord:enabled=>invoke('wake-word',enabled), dictation:value=>invoke('dictation',value), audio:enabled=>invoke('audio',enabled),
  attach:()=>invoke('attach'), attachDropped:file=>{let path='';try{path=webUtils.getPathForFile(file);}catch{}return invoke('attach-dropped',path);}, export:()=>invoke('export'), newChat:()=>invoke('new-chat'),
  selectChat:id=>invoke('select-chat',id), timerCancel:id=>invoke('timer-cancel',id),
  timerControl:value=>invoke('timer-control',value), window:action=>invoke('window',action),
  pointer:inside=>invoke('pointer',inside),
  subscribeLevel:callback=>{const fn=(_event,value)=>callback(value);ipcRenderer.on('talby:level',fn);return()=>ipcRenderer.removeListener('talby:level',fn);},
  subscribeReplay:callback=>{const fn=(_event,value)=>callback(value);ipcRenderer.on('talby:replay',fn);return()=>ipcRenderer.removeListener('talby:replay',fn);},
  subscribeMessage:callback=>{const fn=(_event,value)=>callback(value);ipcRenderer.on('talby:message',fn);return()=>ipcRenderer.removeListener('talby:message',fn);},
  subscribe:callback=>{const fn=(_event,value)=>callback(value);ipcRenderer.on('talby:update',fn);return()=>ipcRenderer.removeListener('talby:update',fn);}
}));
