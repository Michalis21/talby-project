'use strict';
const {rx}=require('./rx.cjs');
const {navigationURL,chromeSearchURL}=require('./browser-url.cjs');
const {parseFormReview}=require('./form-review.cjs');
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[.!?]+$/,'').trim();
const chrome='(?<browser>(?:talby |google )?chrome)';
const search='(?:search(?: the web| google)?|look up|ψ[άα]ξε|αναζ[ήη]τησε|ψ[άα]ξεις|αναζητ[ήη]σεις)';
const chromeSearchPatterns=[
  rx('^'+search+' (?:in|on|using|with|στο) '+chrome+' (?:(?:for|για) )?(?<query>.+)$','iu'),
  rx('^'+search+' (?:(?:for|για) )?(?<query>.+?) (?:in|on|using|with|στο) '+chrome+'$','iu'),
  rx('^(?:open|launch|start) '+chrome+' (?:and(?: then)?|then|to) '+search+' (?:for )?(?<query>.+)$','iu')
];

function parseChromeSearch(clean){
  const request=clean.replace(/[.!?]+$/,'').replace(/,?\s+please$/i,'').trim();
  for(const pattern of chromeSearchPatterns){
    const match=pattern.exec(request)?.groups;
    const query=match?.query.trim();
    if(!query)continue;
    try{chromeSearchURL(query);}
    catch(error){return {type:'clarify',message:error.message};}
    return {type:'search',query,browser:match.browser.toLowerCase().startsWith('talby ')?'talby-chrome':'chrome'};
  }
  return null;
}
const namedPage='(?:the |this |my )?(?:shared |active |current |selected )?(?:(?:chrome|browser) )?(?:page|tab)(?: (\\d{1,2}))?';
const pageBrief=rx('^(?:(?:summari[sz]e|sum up|recap|condense|shorten|give me (?:a (?:quick |short )?(?:brief|summary)|the (?:gist|short version|main points|key points)) of|tl;?dr(?: of| for)?) (?:'+namedPage+'|(?:the |this )(?:article|post|story|web ?page|website|site)))$|^tl;?dr$|^what(?: does (?:this|the) (?:article|page|post|story) say|(?:\'s| is) (?:the gist|the point) of this(?: (?:article|page|post|story))?)$');
const pagePDF=rx('^(?:save|export|capture) '+namedPage+' (?:as|to) (?:a )?pdf$');
// "Copy the text from this page into a new Word document", "Save this page as a Word doc",
// "Make a Word document from this page": the page's own text, word for word, as a .docx.
const wordDoc='(?:a )?(?:new )?(?:word (?:document|doc|file)|docx(?: file)?|word)';
const pageDocx=rx('^(?:(?:copy|put|paste|save|export|turn|convert|send)(?: all)?(?: of)?(?: the)?(?: (?:text|contents?|words|article))?(?: (?:from|of|on|in))? '+namedPage+' (?:in|into|to|as|in ?to) '+wordDoc+'|(?:make|create|start)(?: me)? '+wordDoc+' (?:from|of|with) (?:the (?:text|contents?) (?:of|from|on) )?'+namedPage+')$');
const followups=[
  ['read',/^(?:read|inspect) (?:it|that (?:page|tab))$|^διαβασε (?:τη|την) σελιδα$/],
  ['brief',/^summari[sz]e (?:it|that (?:page|tab))$|^συνοψισε (?:τη|την) σελιδα$/],
  ['pdf',/^(?:save|export) (?:it|that (?:page|tab)) (?:as|to) (?:a )?pdf$|^αποθηκευσε (?:τη|την) σελιδα ως pdf$/]
];

function captureCommand(text,websites){
  const input=text.replace(/[.!?]+$/,'').trim();
  const launch=input.match(/^(?:open|launch|[άα]νοιξε) (.+?) (?:in|using|στο) (talby chrome|(?:google )?chrome)(?:\s*,?\s+(?:and(?: then)?|then|και(?: μετ[άα])?)\s+(.+))?$/iu);
  if(launch){
    const [,destination,chrome,next]=launch;
    const key=fold(destination);
    // Ordinary Chrome handoffs stay separate. A referenced follow-up is tied to
    // the new workspace page instead of whichever tab was selected earlier.
    if(!next&&!/^talby /i.test(chrome)&&!/^https?:/i.test(destination))return null;
    const follow=next&&fold(next);
    const mode=follow?followups.find(([,pattern])=>pattern.test(follow))?.[0]:'open';
    if(!mode)return null;
    try{return {type:'browser-capture',mode,url:navigationURL(Object.hasOwn(websites,key)?websites[key]:destination)};}
    catch(error){return {type:'clarify',message:error.message,clarification:{kind:'command'}};}
  }
  const s=fold(input),pdf=s.match(pagePDF),brief=s.match(pageBrief),docx=s.match(pageDocx);
  if(docx){const number=docx[1]||docx[2];return {type:'browser-capture',mode:'docx',...(number?{tab:Number(number)}:{})};}
  const number=(pdf||brief)?.[1];
  if(pdf||brief)return {type:'browser-capture',mode:pdf?'pdf':'brief',...(number?{tab:Number(number)}:{})};
  if(/^συνοψισε (?:τη|την) (?:ενεργη |κοινοποιημενη )?σελιδα(?: του chrome)?$/.test(s))return {type:'browser-capture',mode:'brief'};
  if(/^αποθηκευσε (?:τη|την) (?:ενεργη |κοινοποιημενη )?σελιδα(?: του chrome)? ως pdf$/.test(s))return {type:'browser-capture',mode:'pdf'};
  return null;
}

// Questions about the page the person shared: "what are the three most important points
// here?", "find the price and release date on this page", "read this article and give me
// its main arguments". The question itself goes to the person's own AI with the page text.
const PAGE=String.raw`(?:on (?:this|the) (?:page|site|tab|article)|in (?:this|the) (?:article|page|tab)|(?:of|from|about) (?:this|the) (?:page|article|tab))`;
function pageQuestion(text){
  const t=String(text).replace(/\s+/g,' ').trim();
  if(!t||t.length>300)return null;
  const f=fold(t).replace(/[.!?]+$/,'');
  let m=f.match(/^read (?:this|the) (?:article|page)(?: for me)?,? and (.+)$/);
  if(m)return t.replace(/^read (?:this|the) (?:article|page)(?: for me)?,? and /i,'').replace(/^./,c=>c.toUpperCase());
  if(rx(`^(?:what|which|who|when|where|why|how|is|are|does|do|can|list|find|get|extract|pull out|give me|tell me|show me)\\b.*\\b${PAGE}$`).test(f))return t;
  if(/^(?:what|how) (?:does|do) (?:this|the) (?:page|article|tab|site|post) (?:say|says|explain|describe)\b|^(?:does|did|do|is|are) (?:this|the) (?:page|article|tab|site|post) (?:say|mention|list|state|claim|show|include)\b|\baccording to (?:this|the) (?:page|article|tab|site)\b/.test(f))return t;
  // A bare "here" counts only with page words: "what time is it here" is not about the page.
  if(/\bhere$/.test(f)&&/\b(?:points?|arguments?|price|prices|dates?|says?|said|mentioned|author|important|main|key|details|listed|written|summary|claims?|conclusions?|steps)\b/.test(f)&&/^(?:what|which|who|when|where|why|how|is|are|does|do|list|find|get|extract|give me|tell me|show me)\b/.test(f))return t;
  if(/^(?:what are|give me|list|tell me) (?:the )?(?:key|main|most important) (?:points|arguments|ideas|takeaways|facts)(?: (?:of|in|from) (?:this|the) (?:article|page|tab))?$/.test(f))return t;
  // "Search this page for price", "find on page invoice", "what is this page about": the same page question, worded the other way round.
  if((m=f.match(/^(?:search|look through|look at|check|scan) (?:this|the) (?:page|article|tab|site) for (.{2,80})$|^find on (?:this )?(?:page|tab) (.{2,80})$/)))return `Find ${(m[1]||m[2]).trim()} on this page`;
  if(/^what(?:'s| is) (?:this|the) (?:page|article|tab|site) (?:about|for)$/.test(f))return 'What is this page about?';
  return null;
}
const {parseTabCommand,validateTabStep}=require('./tab-tools.cjs');
const {parseFill,parseDownload,validateWebTask}=require('./web-tasks.cjs');
// "Compare these three products", "compare these companies by features, pricing and
// limitations", "summarize everything I have open": several open pages at once.
const WEB_THINGS='(?:pages|tabs|products|sites|websites|articles|options|offers|plans|companies|services|tools|apps|deals|listings|models|phones|laptops|hotels|flights|reviews|courses|cars|subscriptions|providers|brands|items)';
function tabsCommand(text){
  const t=String(text).replace(/\s+/g,' ').trim();
  if(!t||t.length>300)return null;
  const f=fold(t).replace(/[.!?]+$/,'');
  let m=f.match(rx(`^(?:please )?compare (?:these|the|my|all(?: the| my)?|the open|my open)(?: (?:two|three|four|five|six|\\d))? (?:open )?${WEB_THINGS}(?: (?:i have open|i've got open|that are open|in my tabs|in these tabs|i opened))?(?:,? (?:by|on|for|in terms of|looking at|focusing on) (.+))?$`));
  if(m){const focus=m[1]?t.slice(t.length-m[1].length-(t.match(/[.!?]+$/)?.[0].length||0)).replace(/[.!?]+$/,'').trim():'';return {type:'browser-capture',mode:'compare',...(focus?{question:focus.slice(0,300)}:{})};}
  if(/^(?:please )?(?:summari[sz]e|recap|give me (?:a summary|an overview) of|what(?:'s| is) in) (?:everything|all(?: of)? (?:the )?(?:pages|tabs|sites)?) ?(?:i have|i've got|that's|that is|i've) open$|^(?:please )?(?:summari[sz]e|recap|give me (?:a summary|an overview) of|what(?:'s| is) in) (?:all )?(?:of )?my (?:open )?tabs$|^(?:please )?(?:summari[sz]e|recap) (?:all )?(?:the |my )?(?:open )?tabs$/.test(f))return {type:'browser-capture',mode:'tabs'};
  return null;
}
function parseBrowserCommand(clean,websites={}){
  if(parseFormReview(clean))return {type:'browser-capture',mode:'form'};
  const several=tabsCommand(clean);
  if(several)return several;
  const tabs=parseTabCommand(clean);
  if(tabs)return tabs;
  const task=parseFill(clean)||parseDownload(clean);
  if(task)return task;
  const capture=captureCommand(clean,websites);
  if(capture)return capture;
  const question=pageQuestion(clean);
  if(question)return {type:'browser-capture',mode:'ask',question};
  const s=fold(clean);let match;
  if(/^(?:show|list|see)(?: me)?(?: my| the| all)?(?: shared| open)? (?:browser |chrome |talby chrome )?tabs(?: (?:i(?:'ve| have)? shared|that are shared|shared with talby))?(?: (?:in|from) (?:chrome|talby chrome|the browser))?$|^(?:what|which) (?:chrome |browser )?tabs (?:are|have i) shared$|^δειξε(?: μου)? τις (?:κοινοποιημενες |ανοιχτες )?καρτελες(?: (?:του|στο) chrome)?$/.test(s)&&/shared|chrome|browser|κοινοποιημενες|chrome/.test(s))return {type:'browser-tabs'};
  if(/^(?:read|inspect)(?: the| this| my)? (?:shared |browser )?page$|^διαβασε(?: μου)? (?:τη|την) σελιδα(?: του browser)?$/.test(s))return {type:'browser-read'};
  if(/^(?:read|inspect|show me) (?:the )?shared (?:chrome (?:tab|page)|(?:tab|page) (?:in|on) chrome)$|^διαβασε(?: μου)? την κοινοποιημενη καρτελα (?:στο|του) chrome$/.test(s))return {type:'browser-read'};
  if(/^(?:read|inspect|show me) (?:the |my |this )?(?:current |active )?(?:chrome (?:tab|page)|(?:tab|page) (?:in|on) chrome)$|^διαβασε(?: μου)? (?:την καρτελα|τη σελιδα|την ενεργη καρτελα) (?:στο|του) chrome$/.test(s))return {type:'browser-read'};
  if(match=s.match(/^(?:read|inspect) (?:shared )?(?:browser )?tab (\d{1,2})$|^διαβασε την καρτελα (\d{1,2})$/))return {type:'browser-read',tab:Number(match[1]||match[2])};
  if(match=s.match(/^(?:click|press)(?: on)? browser item (\d{1,2})$|^πατησε(?: μου)? το στοιχειο (\d{1,2}) του browser$/))return {type:'browser-click',index:Number(match[1]||match[2])};
  if(match=clean.match(/^(?:type|enter) ("(?:[^"\\]|\\.)*") (?:in|into) browser item (\d{1,2})[.!]?$/i)||clean.match(/^γρ[αά]ψε ("(?:[^"\\]|\\.)*") στο στοιχε[ιί]ο (\d{1,2}) του browser[.!]?$/i)){try{return {type:'browser-type',value:JSON.parse(match[1]),index:Number(match[2])};}catch{return {type:'clarify',message:'Put the text in double quotes, for example: Type "Hello" into browser item 2.'};}}
  if(match=s.match(/^scroll(?: the)? (?:browser|page) (up|down)$|^κυλησε(?: τον)? browser (πανω|κατω)$/))return {type:'browser-scroll',direction:match[1]||(match[2]==='πανω'?'up':'down')};
  if(/^(?:open|launch|start) (?:google )?chrome (?:and|then|to) (?:find|search|read|research|summari[sz]e)\b/.test(s))return {type:'clarify',message:'Open the page in Talby Chrome or share it from your regular Chrome, then ask me to read the shared page. I can’t run that combined browser task yet.'};
  return null;
}
function validateBrowserStep(step){
  const tabStep=validateTabStep(step);if(tabStep)return tabStep;
  const taskStep=validateWebTask(step);if(taskStep)return taskStep;
  if(!['browser-tabs','browser-read','browser-capture','browser-click','browser-type','browser-scroll'].includes(step.type))return null;
  const out={type:step.type};
  if(['browser-read','browser-capture'].includes(step.type)&&step.tab!==undefined){if(!Number.isInteger(step.tab)||step.tab<1||step.tab>20)throw new Error('Choose a shared browser tab between 1 and 20.');out.tab=step.tab;}
  if(step.type==='browser-capture'){
    if(!['open','read','brief','pdf','docx','ask','compare','tabs','form'].includes(step.mode)||(['open','read'].includes(step.mode)&&step.url===undefined)||(step.mode==='ask'&&(typeof step.question!=='string'||!step.question.trim()))||(['ask','compare','tabs'].includes(step.mode)&&(step.url!==undefined||(step.question!==undefined&&(typeof step.question!=='string'||step.question.length>300||/[\x00-\x1f]/.test(step.question)))))||(['compare','tabs'].includes(step.mode)&&step.tab!==undefined)||(step.mode==='form'&&step.url!==undefined)||(!['ask','compare'].includes(step.mode)&&step.question!==undefined)||
      (step.tab!==undefined&&step.url!==undefined))throw new Error('Choose one Chrome page to open, read, summarize or save.');
    out.mode=step.mode;
    if(typeof step.question==='string'&&step.question.trim())out.question=step.question.trim();
    if(step.url!==undefined)out.url=navigationURL(step.url);
  }
  if(['browser-click','browser-type'].includes(step.type)){if(!Number.isInteger(step.index)||step.index<1||step.index>80)throw new Error('Choose an item number between 1 and 80 from the last page snapshot.');out.index=step.index;}
  if(step.type==='browser-type'){if(typeof step.value!=='string'||!step.value||step.value.length>2000||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(step.value))throw new Error('Enter ordinary text up to 2,000 characters.');out.value=step.value;}
  if(step.type==='browser-scroll'){if(!['up','down'].includes(step.direction))throw new Error('Choose scroll up or down.');out.direction=step.direction;}
  return out;
}
module.exports={parseBrowserCommand,validateBrowserStep,parseChromeSearch};
