'use strict';
// Questions about Talby itself get a short true answer instead of an AI guess:
// the version, who to write to, and where privacy is explained. Nothing here changes anything.
const SUPPORT='librys2026@gmail.com';
const clean=t=>String(t||'').normalize('NFKC').toLowerCase().replace(/[’']/g,"'").replace(/^(?:hey |ok |okay )?talby[, ]+/,'').replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
function parseAbout(request){
  const t=clean(request);if(!t||t.length>60)return null;
  if(/^(?:what|which) (?:version|build) (?:are you|is this|of talby(?: is this)?|am i (?:on|using|running))$|^(?:talby |your )?version$|^what(?:'s| is) (?:the |your )?(?:talby )?version$/.test(t))return 'version';
  if(/^(?:send|give) (?:some |my )?(?:feedback|a suggestion|suggestions)(?: to talby)?$|^(?:report|file) (?:a )?(?:bug|problem|issue)$|^(?:i found|there(?:'s| is)) a bug$|^(?:contact|reach|email|get) (?:talby )?(?:support|help|the team|the developers?)$|^how (?:do i|can i) (?:contact|reach) (?:support|you|the team)$/.test(t))return 'contact';
  if(/^(?:who (?:made|built|created) (?:you|talby)|what(?:'s| is) your name|who are you|what are you)$/.test(t))return 'who';
  if(/^(?:is|are) (?:my (?:data|voice|screen|files)|talby|this|everything) (?:private|safe|secure)(?: on this pc)?$|^do you (?:record|store|keep|save) (?:my )?(?:voice|audio|screen|data)$|^is my (?:data|voice|privacy) (?:private|safe|protected)$/.test(t))return 'privacy';
  return null;
}
function aboutAnswer(topic,{version=''}={}){
  if(topic==='version')return `I’m Talby${version?' '+version:''}. For updates, check the Talby website or say “Check for updates” if your build offers it.`;
  if(topic==='contact')return `Write to ${SUPPORT}. Say what you asked me, what you expected and what happened instead. That’s enough to find it. I send nothing for you.`;
  if(topic==='who')return `I’m Talby, a voice-first assistant for your PC. I open apps, run timers, find files and answer questions, and I’d rather tell you plainly what I can’t do than guess. Questions or ideas: ${SUPPORT}.`;
  if(topic==='privacy')return 'Your voice, the words on your screen and your files stay on this PC. Quick actions never leave it, and screen memory (if you turn it on) lives in memory only. Cloud AI is used only for questions that aren’t private-looking, and only when you’ve connected it. Say “What can you see right now” for a live privacy check.';
  return null;
}
module.exports={parseAbout,aboutAnswer,SUPPORT};
