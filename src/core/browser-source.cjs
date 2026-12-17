'use strict';
const {matchesChromeSearch}=require('./browser-url.cjs');

const {checkBrowserTarget}=require('./action-target.cjs');
const {reportHTML}=require('./files.cjs');
const {formReviewMessage}=require('./form-review.cjs');
const {stripHidden,quoteUntrusted,dataRule}=require('./untrusted.cjs');

function browserReadMessage(data){
  return data.title+'\n'+data.url+'\n\n'+data.text.slice(0,12000)+(data.text.length>12000?'\n[Text preview limited to 12,000 characters]':'')+
    (data.elements.length?'\n\nPage items:\n'+data.elements.map((item,index)=>(index+1)+'. '+item.role+' · '+item.label).join('\n'):'');
}

function pageExcerpts(text){
  const lines=text.split(/\n+/).map(line=>line.trim()).filter(Boolean);
  const sentences=new Intl.Segmenter(undefined,{granularity:'sentence'});
  const seen=new Set();
  const excerpts=[];
  for(const line of lines){
    for(const {segment} of sentences.segment(line)){
      const value=segment.trim();
      if(value.length<48||seen.has(value))continue;
      seen.add(value);
      excerpts.push(value.length<=360?value:value.slice(0,359)+'…');
      if(excerpts.length===5)return excerpts;
    }
  }
  if(!excerpts.length&&lines.length)excerpts.push(lines[0].length<=360?lines[0]:lines[0].slice(0,359)+'…');
  return excerpts;
}

// Without AI, the page's own sentences that best answer the question: words in common, plus
// prices, dates or numbers when the question asks for them. Instant, local, nothing invented.
const STOP=new Set('the a an and or of on in at to for is are was were be this that these those here page what which who how me my give find show tell its it about from with does do did please there their they them you your can could would should main three most important point points key thing things here'.split(' '));
const stem=w=>w.replace(/(?:ing|ed|es|s)$/,'');
function answerLines(text,question,limit=4){
  const q=String(question||'').toLowerCase();
  const want=new Set((q.match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>w.length>2&&!STOP.has(w)).map(stem));
  const kinds=[[/\b(?:price|cost|costs|how much|cheap|expensive|fee|fees)\b/,/[€$£¥]\s?\d|\d[\d.,]*\s?(?:€|eur|usd|gbp|dollars?|euros?)\b/i],
    [/\b(?:date|when|release|released|launch|year|day)\b/,/\b\d{1,2}(?:st|nd|rd|th)? (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{4}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b(?:19|20)\d{2}\b/i],
    [/\b(?:how many|how long|how big|number|percent|weight|weigh|battery|size)\b/,/\d/,1],
    [/\b(?:argu|claim|conclu|critic|verdict|opinion)/,/\b(?:argue|conclude|critics?|because|therefore|however|but|so that|means)\b/i]];
  const segmenter=new Intl.Segmenter(undefined,{granularity:'sentence'}),seen=new Set(),scored=[];
  let order=0;
  for(const line of String(text||'').split(/\n+/))for(const {segment} of segmenter.segment(line)){
    const value=segment.trim().replace(/\s+/g,' ');if(value.length<12||seen.has(value))continue;seen.add(value);
    const words=new Set((value.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]).map(stem));
    let score=0;for(const w of want)if(words.has(w))score+=2;
    for(const [asks,shows,weight=3] of kinds)if(asks.test(q)&&shows.test(value))score+=weight;
    scored.push({value:value.length<=360?value:value.slice(0,359)+'…',score,order:order++});
  }
  const top=Math.max(0,...scored.map(s=>s.score));
  const best=scored.filter(s=>s.score>0&&s.score*2>=top+1).sort((a,b)=>b.score-a.score||a.order-b.order).slice(0,limit).sort((a,b)=>a.order-b.order).map(s=>s.value);
  return best.length?best:pageExcerpts(text);
}
// Pages that are usually private stay with on-device AI only.
const PRIVATE_PAGE=/(?:^|\.)(?:mail\.|outlook\.|accounts?\.|login\.|signin\.|auth\.|bank|paypal\.com$|revolut\.com$|wise\.com$|health|patient|mychart|doctor|nhs\.uk$|gov\.)|(?:^|\.)(?:proton\.me|icloud\.com)$/i;
function privatePage(url){try{const host=new URL(url).hostname;return PRIVATE_PAGE.test(host);}catch{return true;}}
function pagePrompt(page,question){
  return `Answer the question using only the web page below. Quote prices, dates and numbers exactly as the page writes them. If the page doesn't say, answer "The page doesn't say" and stop. Keep it short: a few sentences or a short list. ${dataRule('page')}\n\nQuestion: ${question}\n\nPage title: ${stripHidden(page.title).slice(0,300)}\nPage address: ${page.url}\nPage text:\n${quoteUntrusted(page.text.slice(0,14000))}`;
}
function summaryPrompt(page){
  return `Summarize the web page below for someone who hasn't read it. Start with one sentence saying what it is, then 3 to 5 short bullet points with the most important facts. Use only what the page says; quote prices, dates and numbers exactly as written. No introduction.\n\nPage title: ${page.title}\nPage address: ${page.url}\nPage text:\n<<<\n${page.text.slice(0,14000)}\n>>>`;
}
const NAMES=['A','B','C','D','E','F'];
function shortName(page){try{const host=new URL(page.url).hostname.replace(/^www\./,'');const title=String(page.title||'').split(/\s[|–—-]\s/)[0].trim();return (title&&title.length<=40?title:host).slice(0,40);}catch{return String(page.title||'Page').slice(0,40);}}
function pagesPrompt(pages,mode,focus){
  const each=Math.max(1500,Math.floor(16000/pages.length));
  const body=pages.map((p,i)=>`Page ${NAMES[i]} — ${stripHidden(shortName(p))}\nAddress: ${p.url}\n${quoteUntrusted(p.text.slice(0,each))}`).join('\n\n');
  if(mode==='compare')return `Compare the web pages below${focus?` by ${focus}`:''}, using only what they say. Write one short line per aspect, like "**Price**: ${pages.map((p,i)=>shortName(p)).slice(0,2).join(' …; ')} …". Cover ${focus||'price, main features, limits, and who each one suits'}. Quote prices and numbers exactly as written; if a page doesn't say, write "not stated". End with one line starting "In short:". No introduction. ${dataRule('pages')}\n\n${body}`;
  return `Summarize each web page below in one or two sentences, one line each, as "**Short name**: summary". Then, only if they share a theme, one line starting "Together:". No introduction. ${dataRule('pages')}\n\n${body}`;
}
async function capturePages(action,{browser,resource,checkPolicy,signal,ask}){
  const pins=resource?.browsers||[];
  const read=[];
  for(const pin of pins){
    signal?.throwIfAborted();checkPolicy?.();
    const id=checkBrowserTarget(browser,pin);
    try{const page=await browser.read(id,signal,checkPolicy);if(page.text.trim())read.push(page);}catch(error){if(signal?.aborted)throw error;}
  }
  for(const pin of pins)checkBrowserTarget(browser,pin);
  if(!read.length)throw Object.assign(new Error('None of the open pages had readable text. Open the articles or sign in on them, then try again.'),{notStarted:true});
  if(action.mode==='compare'&&read.length<2)throw Object.assign(new Error('Only one of the open pages had readable text, so there is nothing to compare. Open another page and try again.'),{notStarted:true});
  const sources='\n\nSources:\n'+read.map((p,i)=>`${i+1}. [${shortName(p).replace(/[[\]]/g,'')}](${p.url})`).join('\n');
  const evidence={state:'verified',method:'chrome-current-page'};
  let answer=null;
  if(typeof ask==='function'){try{answer=await ask(pagesPrompt(read,action.mode,action.question),{signal,privateOnly:read.some(p=>privatePage(p.url))});}catch(error){if(signal?.aborted)throw error;answer=null;}}
  for(const pin of pins)checkBrowserTarget(browser,pin);
  if(typeof answer==='string'&&answer.trim())return {kind:'browser',evidence,message:answer.trim()+sources};
  const why=read.some(p=>privatePage(p.url))?'One of the pages looks private, so only on-device AI may read it. Turn on on-device AI to '+(action.mode==='compare'?'compare them.':'summarize them.'):'No AI is available right now, so here are each page’s key lines instead. Turn on on-device AI or connect free AI for a '+(action.mode==='compare'?'side-by-side comparison.':'summary.');
  const lines=read.map(p=>`**${shortName(p)}**\n${(pageExcerpts(p.text)[0]||p.text.slice(0,300)).replace(/\s+/g,' ').slice(0,300)}`).join('\n\n');
  return {kind:'browser',evidence,message:`${why}\n\n${lines}${sources}`};
}
async function captureBrowserPage(action,{browser,resource,save,saveDoc,checkPolicy,signal,ask}){
  if(action.mode==='compare'||action.mode==='tabs')return capturePages(action,{browser,resource,checkPolicy,signal,ask});
  const opened=action.url?await browser.openPage(action.url,resource.navigation,signal,checkPolicy):null;
  const opening=opened?{committed:true,commitMessage:'Chrome opened the verified page before cancellation.'}:{};
  if(action.mode==='open'){
    return {...opening,message:'Opened and verified in Talby Chrome: '+opened.title+'\n'+opened.url,kind:'browser',
      evidence:{state:'verified',method:'chrome-page-load'}};
  }
  try{
    const grant=opened?browser.grant(opened.id):null;
    const pinned=grant?{id:grant.id,url:opened.loadedURL,mode:grant.mode,clientId:grant.clientId}:resource.browser;
    const check=()=>{
      signal?.throwIfAborted();
      checkPolicy?.();
      return checkBrowserTarget(browser,pinned);
    };
    const id=check();
    browser.select(id);
    const page=await browser.read(id,signal,checkPolicy);
    check();
    const evidence={state:'verified',method:'chrome-current-page'};
    if(action.mode==='read')return {...opening,message:browserReadMessage(page),kind:'browser',evidence};
    if(action.mode==='form')return {...opening,message:formReviewMessage(page),kind:'browser',evidence};
    if(action.mode==='ask'){
      if(!page.text.trim())throw Object.assign(new Error('The shared page has no readable text. Open the article or sign in on the page, then try again.'),{notStarted:true});
      let answer=null;
      if(typeof ask==='function'){try{answer=await ask(pagePrompt(page,action.question),{signal,privateOnly:privatePage(page.url)});}catch(error){if(signal?.aborted)throw error;answer=null;}}
      check();
      if(typeof answer==='string'&&answer.trim())return {...opening,kind:'browser',evidence,message:`${answer.trim()}\n\nFrom: ${page.title}\n${page.url}`};
      const lines=answerLines(page.text,action.question);
      return {...opening,kind:'browser',evidence,message:`${privatePage(page.url)?'This looks like a private page, so only on-device AI may read it. Turn on on-device AI to ask about it.':'No AI is available to answer that right now. Turn on on-device AI or connect free AI.'} Here are the page’s key lines instead:\n\n${lines.join('\n\n')||page.text.slice(0,600)}\n\nFrom: ${page.title}\n${page.url}`};
    }
    if(action.mode==='docx'){
      // The page's own words, in order, as a new Word document: no AI, nothing rewritten.
      const text=page.text.replace(/\r/g,'').split(/\n{2,}|\n/).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean);
      if(!text.length)throw Object.assign(new Error('The shared page has no readable text. Open the article or sign in on the page, then try again.'),{notStarted:true});
      if(typeof saveDoc!=='function')throw Object.assign(new Error('Word documents can’t be saved here.'),{notStarted:true});
      const title=String(page.title||'Web page').replace(/[#*_`\[\]]/g,'').trim().slice(0,120)||'Web page';
      const markdown=['# '+title,'Source: '+page.url,...text].join('\n\n');
      check();
      const saved=await saveDoc(markdown,{title,signal});
      check();
      return {...opening,kind:'report',message:`${saved.message}\n\nCopied ${text.length} paragraph${text.length===1?'':'s'} from “${title}”, word for word.\n${page.url}`,evidence:{state:'verified',method:'file-read-back'}};
    }
    const excerpts=pageExcerpts(page.text);
    if(!excerpts.length)throw Object.assign(new Error('The verified page has no readable text. Open the article or sign in on the page, then try again.'),{notStarted:true});
    if(action.mode==='brief'){
      // A real summary from the person's own AI; without AI, the page's own key lines.
      let answer=null;
      if(typeof ask==='function'){try{answer=await ask(summaryPrompt(page),{signal,privateOnly:privatePage(page.url)});}catch(error){if(signal?.aborted)throw error;answer=null;}}
      check();
      if(typeof answer==='string'&&answer.trim())return {...opening,kind:'browser',evidence,message:`${answer.trim()}\n\nFrom: ${page.title}\n${page.url}`};
      const why=typeof ask!=='function'?'':privatePage(page.url)?'This looks like a private page, so only on-device AI may summarize it. Here are its key lines.\n\n':'No AI is available for a summary right now, so here are the page’s key lines. Turn on on-device AI or connect free AI for a summary.\n\n';
      return {...opening,kind:'browser',evidence,message:why+page.title+'\n'+page.url+'\n\nKey excerpts from the page\n'+excerpts.join('\n\n')};
    }
    const result=await save(reportHTML({name:'Page brief · '+page.title,sections:[
      {heading:'Source',lines:[page.url]},
      {heading:'Key excerpts',lines:excerpts},
      {heading:'Coverage',lines:['Captured from the visible page text. The brief uses excerpts from one source.']}
    ]}),signal,{defaultPath:'Talby page brief.pdf',exclusive:true,beforeSave:check});
    return {...result,evidence:{state:'verified',method:'file-read-back'}};
  }catch(error){
    if(!opened)throw error;
    throw Object.assign(new Error('Chrome opened and verified the page. The remaining action did not complete. '+error.message,{cause:error}),
      {mayHaveRun:true,cancelled:signal?.aborted===true||error.cancelled===true,code:error.code,reason:error.reason});
  }
}

async function searchChrome(query,{browser,resource,signal,checkPermission}){
  const target=new URL(resource.target.url);
  const opened=await browser.openPage(target.href,resource.navigation,signal,checkPermission);
  const loaded=new URL(opened.loadedURL);
  if(!matchesChromeSearch(loaded,target)){
    throw Object.assign(new Error('Google opened another page in Talby Chrome. Review the tab before trying again.'),{
      code:'browser-navigation-unverified',mayHaveRun:true
    });
  }
  return {message:'Opened Google results for “'+query+'” in Talby Chrome.',kind:'website',committed:true,
    commitMessage:'The search page opened before cancellation completed.',evidence:{state:'verified',method:'chrome-page-load'}};
}

module.exports={answerLines,summaryPrompt,pagesPrompt,shortName,pagePrompt,privatePage,browserReadMessage,captureBrowserPage,searchChrome};
