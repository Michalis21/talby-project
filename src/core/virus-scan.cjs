'use strict';
// "Is the file I just downloaded safe?", "Scan my PC for viruses", "How's the scan going?" (CAT-A442).
// Windows' own scanner does the looking, on this PC. Signature: ask about the download before you open it, in one
// sentence, and hear a plain yes or no; a long look runs while you work and Talby tells you how it ended.
// Talby never opens, changes or deletes the file. "Found nothing" is said only when the scanner said so itself.
const path=require('node:path');
const fold=t=>String(t||'').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim().replace(/^(?:(?:hey|ok|okay|please|can you|could you|talby)[, ]+)+/,'').replace(/[.!?]+$/,'').replace(/ (?:please|for me|thanks|now|right now)$/,'');
const PC='(?:my |the |this )?(?:pc|computer|laptop|system|machine|windows|c drive|hard drive|disk)',BAD='(?:viruses|virus|a virus|malware|threats|spyware|trojans)';
const FILE="(?:(?:the |that |this |my )?(?:(?:last|latest|newest|new|recent) )?(?:file|thing|program|app|installer|setup|document|attachment|zip)? ?(?:that )?(?:i|i've|i have)(?: just)? (?:just )?download(?:ed)?|(?:the |that |this |my )?(?:last |latest |newest |new |recent )?download(?:ed file)?)";
const RULES=[
  ['download',new RegExp(`^(?:is|are) ${FILE} (?:safe(?: to (?:open|run|use|install))?|clean|ok(?:ay)?(?: to (?:open|run|install))?|a virus|infected|dangerous|legit)$|^(?:is it|it's|is it really) (?:safe|ok(?:ay)?) to (?:open|run|install|use) ${FILE}$|^(?:can|should) i (?:safely )?(?:open|run|install|trust) ${FILE}(?: safely)?$|^(?:scan|check|virus scan|virus check) ${FILE}(?: for ${BAD})?$|^does ${FILE} have (?:a virus|viruses|malware)$`)],
  ['folder',new RegExp(`^(?:scan|check|virus scan) (?:my |the |all my )?downloads(?: folder)?(?: for ${BAD})?$`)],
  ['pc',new RegExp(`^(?:(?:run|do|start|make|begin) (?:a |an )?(?:quick |new )?(?:virus|malware|antivirus|security|windows defender|defender) (?:scan|check)|(?:scan|virus scan) ${PC}(?: for ${BAD})?|(?:scan|look|search) for ${BAD}(?: on ${PC})?|(?:remove|get rid of) (?:the |any |all )?(?:${BAD})(?: (?:from|on) ${PC})?|quick scan|virus scan)$`)],
  ['status',/^(?:how(?:'s| is) (?:the |my )?(?:virus |malware |security )?scan (?:going|doing|coming along)|is (?:the |my )?(?:virus |malware |security )?scan (?:done|finished|over|ready|still running)(?: yet)?|did (?:the |my )?(?:virus |security )?scan find anything)$/],
  ['stop',/^(?:stop|cancel|end) (?:the |my )?(?:virus |malware |security )?scan(?:ning)?(?: for viruses)?$/]
];
function parseScan(text){
  if(typeof text!=='string'||text.length>140)return null;const s=fold(text);
  const hit=RULES.find(([,re])=>re.test(s));return hit?{type:'help',topic:'virus-scan',op:hit[0]}:null;
}
const PROGRAM=/\.(?:exe|msi|msix|appx|bat|cmd|ps1|vbs|js|jse|wsf|scr|com|pif|jar|reg|lnk|hta|iso|img)$/i;
const shown=name=>{const n=String(name).replace(/[“”"\u0000-\u001f]/g,'').trim();return '“'+(n.length>60?n.slice(0,57)+'…':n)+'”';};
// The scanner's own words → what is true. Exit code 2 means "found something" and also "could not scan".
function readScan(code,out){
  const threats=[...new Set([...String(out).matchAll(/^\s*Threat\s*:\s*(\S.{0,80}?)\s*$/gim)].map(m=>m[1]))].slice(0,3);
  if(threats.length)return {state:'found',threats};
  return {state:code===0?'clean':'failed',threats:[]};
}
const FAILED='Windows’ virus scanner didn’t answer. Another antivirus may be in charge, or it is switched off. Say “Is my computer safe?” to see.';
function resultMessage(kind,r,file){
  if(r.state==='failed')return FAILED;
  if(kind==='download'){
    if(r.state==='found')return `Don’t open ${shown(file)}. Windows found something dangerous in it: ${r.threats[0]}. Say “Open Windows Security” to have it removed.`;
    return `${shown(file)} looks clean: Windows just checked it and found nothing.${PROGRAM.test(file)?' It’s a program, so still only open it if you know who made it.':''}`;
  }
  const where=kind==='folder'?'your Downloads folder':'your PC';
  return r.state==='found'?`Windows found something dangerous on ${where}: ${r.threats.join(', ')}. Say “Open Windows Security” to see it and have it removed.`:`Windows has finished checking ${where} for viruses and found nothing.`;
}
const span=ms=>{const m=Math.round(ms/60000);return m<1?'less than a minute':m===1?'1 minute':`${m} minutes`;};
// run(args)→Promise<{code,out}>. newest()→{name,path}|null, the newest finished file in Downloads. tell(message) speaks up later.
class VirusScan{
  constructor({run,newest,folder,tell,now=Date.now,patience=8000,wait=ms=>new Promise(r=>setTimeout(r,ms))}){Object.assign(this,{run,newest,folder,tell,now,patience,wait});this.active=null;}
  begin(kind,args,file){
    const job={kind,file,since:this.now()};this.active=job;
    job.done=Promise.resolve().then(()=>this.run(args)).then(r=>readScan(r.code,r.out),()=>({state:'failed',threats:[]})).then(r=>{if(this.active===job)this.active=null;return r;});
    return job;
  }
  later(job){job.done.then(r=>{if(!job.stopped)this.tell(resultMessage(job.kind,r,job.file));});}
  async ask(op){
    if(op==='status')return this.active?`Windows is still checking${this.active.kind==='download'?' '+shown(this.active.file):''}, ${span(this.now()-this.active.since)} so far. I’ll tell you how it ends.`:'No virus scan is running. Say “Scan my PC for viruses” to start one.';
    if(op==='stop'){
      const job=this.active;if(!job)return 'No virus scan is running.';
      job.stopped=true;this.active=null;await this.run(['-Scan','-Cancel']).catch(()=>{});return 'Okay, I stopped the virus scan. It didn’t finish, so it says nothing about your PC.';
    }
    if(this.active)return `Windows is already checking${this.active.kind==='download'?' '+shown(this.active.file):''}. I’ll tell you how it ends.`;
    let args=['-Scan','-ScanType','1'],file='';
    if(op!=='pc'){
      const target=op==='folder'?{path:this.folder()}:await this.newest();
      if(!target)return 'There is no finished file in your Downloads folder to check.';
      file=target.name||'';args=['-Scan','-ScanType','3','-File',target.path,'-DisableRemediation'];
    }
    const job=this.begin(op,args,file);
    // One file is usually answered at once. Anything longer goes on in the background.
    const first=await Promise.race([job.done,this.wait(op==='download'?this.patience:1500).then(()=>null)]);
    if(first)return resultMessage(op,first,file);
    this.later(job);
    return op==='download'?`Windows is checking ${shown(file)}. It’s taking a moment, so leave it closed; I’ll tell you as soon as it’s done.`:`Windows is checking ${op==='folder'?'your Downloads folder':'your PC'} for viruses. ${op==='folder'?'':'It usually takes a few minutes. '}Keep working; I’ll tell you how it ends.`;
  }
}
// Windows keeps the newest scanner under ProgramData; the one in Program Files always exists and works too.
const scannerPath=(env=process.env)=>path.win32.join(env.ProgramFiles||'C:\\Program Files','Windows Defender','MpCmdRun.exe');
function runScanner(args,{execFile=require('node:child_process').execFile,file=scannerPath()}={}){
  return new Promise((resolve,reject)=>{execFile(file,args,{windowsHide:true,shell:false,timeout:60*60000,maxBuffer:4*1024*1024},(error,stdout,stderr)=>{if(error&&typeof error.code!=='number')reject(error);else resolve({code:error?error.code:0,out:String(stdout)+String(stderr)});});});
}
module.exports={parseScan,readScan,resultMessage,VirusScan,runScanner,scannerPath};
