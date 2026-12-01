'use strict';
const {matchesChromeSearch}=require('./browser-url.cjs');

const {checkBrowserTarget}=require('./action-target.cjs');
const {reportHTML}=require('./files.cjs');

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

// Pages that are usually private stay with on-device AI only.
const PRIVATE_PAGE=/(?:^|\.)(?:mail\.|outlook\.|accounts?\.|login\.|signin\.|auth\.|bank|paypal\.com$|revolut\.com$|wise\.com$|health|patient|mychart|doctor|nhs\.uk$|gov\.)|(?:^|\.)(?:proton\.me|icloud\.com)$/i;
function privatePage(url){try{const host=new URL(url).hostname;return PRIVATE_PAGE.test(host);}catch{return true;}}
function pagePrompt(page,question){
  return `Answer the question using only the web page below. Quote prices, dates and numbers exactly as the page writes them. If the page doesn't say, answer "The page doesn't say" and stop. Keep it short: a few sentences or a short list.\n\nQuestion: ${question}\n\nPage title: ${page.title}\nPage address: ${page.url}\nPage text:\n<<<\n${page.text.slice(0,14000)}\n>>>`;
}
async function captureBrowserPage(action,{browser,resource,save,checkPolicy,signal,ask}){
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
    if(action.mode==='ask'){
      if(!page.text.trim())throw Object.assign(new Error('The shared page has no readable text. Open the article or sign in on the page, then try again.'),{notStarted:true});
      let answer=null;
      if(typeof ask==='function'){try{answer=await ask(pagePrompt(page,action.question),{signal,privateOnly:privatePage(page.url)});}catch(error){if(signal?.aborted)throw error;answer=null;}}
      check();
      if(typeof answer==='string'&&answer.trim())return {...opening,kind:'browser',evidence,message:`${answer.trim()}\n\nFrom: ${page.title}\n${page.url}`};
      const lines=pageExcerpts(page.text);
      return {...opening,kind:'browser',evidence,message:`${privatePage(page.url)?'This looks like a private page, so only on-device AI may read it. Turn on on-device AI to ask about it.':'No AI is available to answer that right now. Turn on on-device AI or connect free AI.'} Here are the page’s key lines instead:\n\n${lines.join('\n\n')||page.text.slice(0,600)}\n\nFrom: ${page.title}\n${page.url}`};
    }
    const excerpts=pageExcerpts(page.text);
    if(!excerpts.length)throw Object.assign(new Error('The verified page has no readable text. Open the article or sign in on the page, then try again.'),{notStarted:true});
    if(action.mode==='brief'){
      return {...opening,kind:'browser',evidence,message:page.title+'\n'+page.url+'\n\nKey excerpts from the page\n'+excerpts.join('\n\n')};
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

module.exports={pagePrompt,privatePage,browserReadMessage,captureBrowserPage,searchChrome};
