'use strict';
// Turns a proof-reel recording (src/dev/proof-reel.cjs) into things a phone can open:
// proof-reel.mp4 (the desktop, the spoken requests, captions under the picture), proof-reel.html
// (one self-contained page) and a table in the GitHub job summary. Everything stays in the run.
// Usage: node scripts/proof-reel.cjs <folder> <ffmpeg>
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const seconds=ms=>Number.isFinite(ms)?(ms/1000).toFixed(1)+' s':'–';
const clean=text=>String(text||'').replace(/\s+/g,' ').trim();
const html=text=>clean(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const cell=text=>clean(text).replace(/[\\|]/g,'\\$&')||'–';
const stamp=ms=>{const t=Math.max(0,Math.round(ms/10)),p=(n,l=2)=>String(n).padStart(l,'0');return `${Math.floor(t/360000)}:${p(Math.floor(t/6000)%60)}:${p(Math.floor(t/100)%60)}.${p(t%100)}`;};
// ASS treats { } and \ as commands.
const ass=text=>clean(text).replace(/[{}\\]/g,'');
function captions(steps,width,height,strip){
  const lines=[],end=i=>steps.slice(i+1).find(s=>Number.isFinite(s.speechStart))?.speechStart-200;
  steps.forEach((s,i)=>{if(!Number.isFinite(s.speechStart))return;
    const last=end(i)||(s.endAt||s.speechEnd)+3000,shown=Math.min(last,s.answerAt||s.endAt||last);
    lines.push(`Dialogue: 0,${stamp(s.speechStart)},${stamp(shown)},Said,,0,0,0,,Spoken: “${ass(s.said)}”`);
    lines.push(`Dialogue: 0,${stamp(shown)},${stamp(last)},${s.passed?'Done':'Miss'},,0,0,0,,${s.passed?'Checked':'Missed'}: ${ass(s.passed?s.proof:s.error||s.proof)}${s.passed&&s.answerSeenMs<0?' · on screen '+seconds(-s.answerSeenMs)+' before the last word ended':s.passed&&s.voiceMs?' · speaking after '+seconds(s.voiceMs):s.passed&&s.answerMs?' · '+seconds(s.answerMs):''}`);});
  const size=Math.round(strip*0.36),style=(name,colour)=>`Style: ${name},Segoe UI,${size},${colour},&H00000000,&H00000000,0,1,0,0,2,40,40,${Math.round(strip*0.3)},1`;
  return ['[Script Info]','ScriptType: v4.00+',`PlayResX: ${width}`,`PlayResY: ${height+strip}`,'WrapStyle: 0','','[V4+ Styles]','Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    style('Said','&H00F2F5F5'),style('Done','&H00B4E0A8'),style('Miss','&H007A9CFF'),'','[Events]','Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',...lines,''].join('\n');
}
function table(reel){
  const passed=reel.steps.filter(s=>s.passed).length;
  return [`## Proof reel: ${passed} of ${reel.steps.length} spoken requests did what was asked`,'','| Spoken | Heard | Checked on the PC | Result | From end of speech to answer |','|---|---|---|---|---|',
    ...reel.steps.map(s=>`| ${cell(s.said)} | ${cell(s.heard)} | ${cell(s.proof)} | ${s.passed?'✅':'❌ '+cell(s.error||s.reply)} | ${seconds(s.answerMs)} |`),'','Windows’ built-in voices speak the requests into a virtual microphone on a GitHub test PC that also records its own screen, so timings are slower than a normal PC and this does not prove a real room, accent or microphone.',''].join('\n');
}
function page(reel,video){
  const passed=reel.steps.filter(s=>s.passed).length;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Talby proof reel</title><style>
:root{color-scheme:light dark;--bg:#f5f2ec;--ink:#17201f;--soft:#5b6664;--line:#17201f1f;--ok:#1d6b4a;--no:#a8321e}
@media(prefers-color-scheme:dark){:root{--bg:#0e1312;--ink:#eef2f0;--soft:#9daaa7;--line:#eef2f024;--ok:#8fd6b0;--no:#ff9f8c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.45 system-ui,"Segoe UI",sans-serif}
main{max-width:860px;margin:0 auto;padding:28px 18px 56px}h1{font-size:1.7rem;line-height:1.15;margin:0 0 6px;text-wrap:balance}p{margin:0;color:var(--soft)}
video{display:block;width:100%;margin:22px 0;border-radius:14px;background:#000}ol{list-style:none;margin:0;padding:0}li{border-top:1px solid var(--line);padding:16px 0}
button{all:unset;cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center}button:focus-visible{outline:2px solid currentColor;outline-offset:4px;border-radius:6px}
li p{font-size:.95rem}.ok{color:var(--ok)}.no{color:var(--no)}footer{border-top:1px solid var(--line);padding-top:16px;font-size:.9rem;color:var(--soft)}</style></head><body><main>
<h1>${passed} of ${reel.steps.length} spoken requests did what was asked</h1><p>Talby ${html(reel.version)}${reel.commit?' · '+html(reel.commit.slice(0,7)):''} · ${html(reel.recordedAt.slice(0,16).replace('T',' '))} UTC · real app, real Windows</p>
<video controls playsinline preload="metadata" src="${video}"></video><ol>
${reel.steps.map(s=>`<li><button type="button" data-at="${Math.max(0,((s.speechStart||0)-500)/1000).toFixed(1)}">“${html(s.said)}”</button><p>Heard: ${html(s.heard)||'nothing'}</p><p>Answered: ${html(s.reply)||'nothing'}${s.answerMs?` (${seconds(s.answerMs)} after the last word)`:''}</p><p class="${s.passed?'ok':'no'}">${s.passed?'Checked':'Missed'}: ${html(s.proof)}${s.error?'. '+html(s.error):''}</p></li>`).join('\n')}
</ol><footer>Tap a request to jump to it. Windows’ built-in voices speak into a virtual microphone on a GitHub test PC that also records its own screen, so timings run slower than on a normal PC. This does not prove a real room, accent or microphone.</footer></main>
<script>const v=document.querySelector('video');document.querySelectorAll('button').forEach(b=>b.onclick=()=>{v.currentTime=Number(b.dataset.at);v.play();v.scrollIntoView({block:'start'});});</script></body></html>`;
}
function build(dir,ffmpeg){
  const reel=JSON.parse(fs.readFileSync(path.join(dir,'reel.json'),'utf8')),summary=table(reel);console.log(summary);
  if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary);
  const run=(args,options={})=>spawnSync(ffmpeg,args,{cwd:dir,encoding:'utf8',maxBuffer:1<<26,...options});
  const probe=/Video:.*?\b(\d{3,5})x(\d{3,5})\b/.exec(run(['-hide_banner','-i','desktop.mp4']).stderr);if(!probe)throw new Error('The recording could not be read.');
  const width=Math.min(1280,Number(probe[1])),height=Math.round(Number(probe[2])*width/Number(probe[1])/2)*2,strip=Math.round(height*0.11/2)*2,zoom=Math.round(height*0.26/2)*2;
  fs.writeFileSync(path.join(dir,'captions.ass'),captions(reel.steps,width,height+zoom,strip));
  const spoken=[...reel.steps.map((s,i)=>({at:s.speechStart,file:`clip-${i+1}.wav`})),...(reel.voice||[]).filter(c=>/^voice-\d+\.wav$/.test(c.file)&&fs.existsSync(path.join(dir,c.file)))].filter(c=>Number.isFinite(c.at));
  const filters=[`[0:v]scale=${width}:${height}:flags=lanczos,split[full][top]`,
    // Talby's pill sits at the top centre and is tiny on a phone, so that part is shown again, enlarged, under the picture.
    `[top]crop=${Math.round(width*0.36/2)*2}:${Math.round(height*0.13/2)*2}:${Math.round(width*0.32/2)*2}:0,scale=-2:${zoom}:flags=lanczos[pill]`,
    `[full]pad=${width}:${height+zoom+strip}:0:0:color=0x0e1312[tall]`,`[tall][pill]overlay=(W-w)/2:${height},ass=captions.ass[v]`,...spoken.map((c,i)=>`[${i+1}:a]adelay=${Math.max(0,Math.round(c.at))}:all=1[a${i}]`)];
  if(spoken.length)filters.push(spoken.map((_,i)=>`[a${i}]`).join('')+`amix=inputs=${spoken.length}:normalize=0[a]`);
  const made=run(['-y','-i','desktop.mp4',...spoken.flatMap(c=>['-i',c.file]),'-filter_complex',filters.join(';'),'-map','[v]',...(spoken.length?['-map','[a]','-c:a','aac','-b:a','96k']:[]),'-c:v','libx264','-preset','medium','-crf','27','-pix_fmt','yuv420p','-movflags','+faststart','proof-reel.mp4']);
  if(made.status!==0)throw new Error('The video could not be made: '+String(made.stderr).slice(-600));
  fs.writeFileSync(path.join(dir,'proof-reel.html'),page(reel,'data:video/mp4;base64,'+fs.readFileSync(path.join(dir,'proof-reel.mp4')).toString('base64')));
}
module.exports={captions,table,page,stamp,build};
if(require.main===module)build(path.resolve(process.argv[2]),process.argv[3]);
