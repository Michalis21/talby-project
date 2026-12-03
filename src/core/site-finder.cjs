'use strict';
// "Open the website where I manage my projects": Talby looks through the person's own
// browser bookmarks (Chrome, Edge, Brave; read locally, never sent anywhere) for the site
// that fits the description, and opens it only when one clearly fits. Otherwise it lists
// the closest few, or names common sites for that job without opening any of them.
const fsp=require('node:fs/promises'),path=require('node:path');

const fold=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
// What people use sites for, with the words and services that usually mean it.
const PURPOSES={
  projects:{label:'project management',words:['project','projects','task','tasks','board','boards','kanban','sprint','backlog','roadmap','tickets','issues','work','εργα','εργο','εργων','εργασιες','εργασια','project'],sites:['trello.com','asana.com','atlassian.net','jira','linear.app','notion.so','monday.com','clickup.com','basecamp.com','todoist.com','airtable.com','wrike.com'],common:['Trello','Asana','Notion']},
  email:{label:'email',words:['email','emails','mail','inbox','messages','αλληλογραφια','εισερχομενα','mail'],sites:['mail.google.com','gmail.com','outlook.live.com','outlook.office.com','mail.yahoo.com','proton.me','icloud.com/mail'],common:['Gmail','Outlook']},
  calendar:{label:'calendar',words:['calendar','meetings','schedule','appointments','events','ημερολογιο','ραντεβου','συναντησεις'],sites:['calendar.google.com','outlook.office.com/calendar','outlook.live.com/calendar','calendly.com'],common:['Google Calendar','Outlook Calendar']},
  code:{label:'code',words:['code','repos','repositories','repository','pull','commits','builds','κωδικας','κωδικα'],sites:['github.com','gitlab.com','bitbucket.org','dev.azure.com'],common:['GitHub','GitLab']},
  documents:{label:'documents',words:['documents','docs','files','notes','writing','write','drafts','wiki','εγγραφα','εγγραφο','σημειωσεις','αρχεια'],sites:['docs.google.com','drive.google.com','notion.so','onedrive.live.com','sharepoint.com','dropbox.com','evernote.com','onenote'],common:['Google Docs','Notion','OneDrive']},
  money:{label:'money',words:['money','bank','banking','budget','finances','finance','expenses','invoices','payments','accounts','τιμολογια','τραπεζα','πληρωμες','εξοδα','χρηματα','λογαριασμοι'],sites:['paypal.com','revolut.com','wise.com','bank','stripe.com','quickbooks','xero.com'],common:[]},
  learning:{label:'learning',words:['learn','learning','courses','classes','lessons','study','homework','school','university','grades','μαθηματα','σχολη','πανεπιστημιο','σπουδες'],sites:['classroom.google.com','moodle','canvas','coursera.org','udemy.com','khanacademy.org','duolingo.com','blackboard'],common:['Google Classroom','Moodle']},
  chat:{label:'chat',words:['chat','team','messages','messaging','talk','συνομιλιες','chat'],sites:['slack.com','teams.microsoft.com','discord.com','web.whatsapp.com','messenger.com','web.telegram.org'],common:['Slack','Microsoft Teams']},
  design:{label:'design',words:['design','designs','mockups','prototypes','wireframes','σχεδια','σχεδιο'],sites:['figma.com','canva.com','miro.com','framer.com'],common:['Figma','Canva']},
  shopping:{label:'shopping',words:['shopping','orders','shop','buy','deliveries','αγορες','παραγγελιες','ψωνια'],sites:['amazon.','ebay.','skroutz.gr','etsy.com','aliexpress.com'],common:[]},
  photos:{label:'photos',words:['photos','pictures','albums','φωτογραφιες'],sites:['photos.google.com','icloud.com/photos','flickr.com','onedrive.live.com/photos'],common:['Google Photos']},
  video:{label:'videos',words:['videos','watch','movies','shows','series','βιντεο','ταινιες','σειρες'],sites:['youtube.com','netflix.com','primevideo.com','disneyplus.com','twitch.tv'],common:['YouTube']}
};
const STOP=new Set('the a an my our i me we us where which that to for of on in at with and or website site page web link one thing usually always do i\'m im use go keep where i'.split(' '));

// "open the website where I manage my projects", "open the site I use for invoices",
// "open my project management site", "go to the page where I check my grades".
function parseSiteFind(s){
  if(typeof s!=='string')return null;
  const t=fold(s).replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
  const m=t.match(/^(?:please )?(?:open|go to|take me to|bring up|show me|launch)(?: up)? (?:the|my) (?:web ?site|site|page|web page|web app)(?: (?:where|that|which|i use|i go to|for)) ?(.+)$/)
    ||t.match(/^(?:please )?(?:open|go to|take me to|bring up)(?: up)? my ([a-z][a-z ]{2,40}?) (?:web ?site|site|page|web app)$/)
    ||t.match(/^(?:ανοιξε|πηγαινε) (?:τη|την|το) (?:σελιδα|ιστοσελιδα|site|σαιτ) (?:οπου|που|για) (.+)$/);
  if(!m)return null;
  const description=m[1].replace(/^(?:where|that|which|i use|for)\s+/,'').replace(/\s+/g,' ').trim();
  if(!description||description.length>120)return null;
  return {type:'site-find',description};
}
function validateSiteFindStep(step){
  if(!step||step.type!=='site-find')return null;
  if(typeof step.description!=='string'||!step.description.trim()||step.description.length>120||/[\x00-\x1f]/.test(step.description)||Object.keys(step).some(k=>!['type','description'].includes(k)))throw new Error('Describe the website in a few words.');
  return {type:'site-find',description:step.description.trim()};
}

const terms=text=>fold(text).split(/[^a-z0-9\u0370-\u03ff]+/).filter(w=>w.length>1&&!STOP.has(w));
const stem=w=>w.replace(/(?:ing|es|s)$/,'');
function purposeOf(description){
  const words=new Set(terms(description).map(stem));
  let best=null,score=0;
  for(const [key,p] of Object.entries(PURPOSES)){const hits=p.words.filter(w=>words.has(stem(w))).length;if(hits>score){best=key;score=hits;}}
  return best;
}

// Every bookmark in Chrome, Edge and Brave profiles (title and https address only).
async function readBookmarks({localAppData=process.env.LOCALAPPDATA,fs=fsp}={}){
  if(!localAppData)return [];
  const browsers=[['Chrome','Google/Chrome/User Data'],['Edge','Microsoft/Edge/User Data'],['Brave','BraveSoftware/Brave-Browser/User Data']];
  const found=[],seen=new Set();
  for(const [browser,dir] of browsers){
    const root=path.join(localAppData,dir);let profiles=[];
    try{profiles=(await fs.readdir(root,{withFileTypes:true})).filter(d=>d.isDirectory()&&/^(?:Default|Profile \d+)$/.test(d.name)).map(d=>d.name);}catch{continue;}
    for(const profile of profiles.slice(0,12)){
      let data;try{const raw=await fs.readFile(path.join(root,profile,'Bookmarks'),'utf8');if(raw.length>20e6)continue;data=JSON.parse(raw);}catch{continue;}
      const walk=(node,folder,depth)=>{
        if(!node||depth>20||found.length>=20000)return;
        if(node.type==='url'&&typeof node.url==='string'&&/^https?:\/\//i.test(node.url)&&node.url.length<=2048){
          if(!seen.has(node.url)){seen.add(node.url);found.push({title:String(node.name||'').slice(0,200),url:node.url,folder,browser});}
        }
        for(const child of Array.isArray(node.children)?node.children:[])walk(child,node.type==='folder'&&node.name?String(node.name).slice(0,80):folder,depth+1);
      };
      for(const rootNode of Object.values(data?.roots||{}))walk(rootNode,'',0);
    }
  }
  return found;
}

function hostOf(url){try{return new URL(url).hostname.replace(/^www\./,'');}catch{return '';}}
function rank(description,bookmarks){
  const purpose=purposeOf(description),p=purpose&&PURPOSES[purpose];
  const want=terms(description).map(stem);
  const scored=bookmarks.map(b=>{
    const host=hostOf(b.url),text=fold(`${b.title} ${b.url} ${b.folder}`),words=new Set(terms(text).map(stem));
    let score=want.filter(w=>words.has(w)).length*2;
    if(p){if(p.sites.some(site=>fold(b.url).includes(site)))score+=5;score+=p.words.filter(w=>words.has(stem(w))).length;}
    return {...b,host,score};
  }).filter(b=>b.score>=3).sort((a,b)=>b.score-a.score||a.title.length-b.title.length);
  // One address per site: the shortest title for a host usually is its home page.
  const byHost=new Map();for(const b of scored)if(!byHost.has(b.host))byHost.set(b.host,b);
  return {purpose,matches:[...byHost.values()]};
}

const label=b=>(b.title||b.host).replace(/\s+/g,' ').trim().slice(0,60);
async function runSiteFind(action,{bookmarks,open}){
  const a=validateSiteFindStep(action);
  const list=await bookmarks();
  const {purpose,matches}=rank(a.description,list);
  const top=matches[0],next=matches[1];
  if(top&&(!next||top.score>=next.score*1.5)){
    await open(top.url);
    return {message:`Opened ${label(top)} (${top.host}) from your ${top.browser} bookmarks. Say “open the site where …” with other words if that’s not the one.`,kind:'website',committed:true,evidence:{state:'handoff',method:'browser-url-handoff'}};
  }
  if(matches.length){
    const options=matches.slice(0,3).map((b,i)=>`${i+1}. ${label(b)} — ${b.host}`).join('\n');
    return {message:`A few of your bookmarks fit “${a.description}”:\n${options}\nSay “open ${matches[0].host}” to open one.`,kind:'clarify',evidence:{state:'unchanged',method:'bookmark-scan'}};
  }
  const common=purpose?PURPOSES[purpose].common:[];
  const tail=list.length?'':' Talby reads Chrome, Edge and Brave bookmarks on this PC, and found none.';
  return {message:`I didn’t find a bookmark for “${a.description}”.${tail}${common.length?` If you use ${common.join(', ')}, say “open ${common[0].toLowerCase().replace(/\s+/g,'')}.com”.`:' Say the site’s address, for example “open trello.com”.'}`,kind:'clarify',evidence:{state:'unchanged',method:'bookmark-scan'}};
}

// "Find my saved design references", "search my bookmarks for recipes": lists matching
// bookmarks (title, site, folder) without opening anything.
function parseBookmarkSearch(s){
  if(typeof s!=='string')return null;
  const t=fold(s).replace(/[.!?]+$/,'').replace(/\s+/g,' ').trim();
  const m=t.match(/^(?:please )?(?:search|look through|check) my bookmarks (?:for|about) (.+)$/)
    ||t.match(/^(?:please )?(?:find|show|list|get)(?: me)? (?:my|the) (?:bookmarks?|bookmarked (?:pages|sites|links)|saved (?:pages|links|sites|bookmarks)) (?:about|for|on|with|from) (.+)$/)
    ||t.match(/^(?:please )?(?:find|show|list|get)(?: me)? my (?:saved|bookmarked) ((?:.+ )?(?:references?|links?|pages?|sites?|websites?|articles?|bookmarks?|reading)(?: (?:about|for|on) .+)?)$/)
    ||t.match(/^(?:βρες|ψαξε) (?:στους |στα )?(?:σελιδοδεικτες|αγαπημενα) (?:μου )?(?:για )?(.+)$/);
  if(!m)return null;
  const query=m[1].replace(/\s+/g,' ').trim();
  if(!query||query.length>80||/^(?:bookmarks?|pages|links|sites)$/.test(query))return null;
  return {type:'bookmark-search',query};
}
function validateBookmarkSearchStep(step){
  if(!step||step.type!=='bookmark-search')return null;
  if(typeof step.query!=='string'||!step.query.trim()||step.query.length>80||/[\x00-\x1f]/.test(step.query)||Object.keys(step).some(k=>!['type','query'].includes(k)))throw new Error('Say what to look for in your bookmarks, in a few words.');
  return {type:'bookmark-search',query:step.query.trim()};
}
async function runBookmarkSearch(action,{bookmarks}){
  const a=validateBookmarkSearchStep(action);
  const list=await bookmarks();
  if(!list.length)return {message:'Talby reads Chrome, Edge and Brave bookmarks on this PC, and found none.',kind:'clarify',evidence:{state:'unchanged',method:'bookmark-scan'}};
  const want=terms(a.query).map(stem).filter(w=>!['save','saved','bookmark','reference','link','page','site'].includes(w));
  const {purpose}=rank(a.query,[]);const p=purpose&&PURPOSES[purpose];
  const hits=list.map(b=>{const words=new Set(terms(`${b.title} ${b.url} ${b.folder}`).map(stem));let score=want.filter(w=>words.has(w)).length*2;if(p&&p.sites.some(site=>fold(b.url).includes(site)))score+=2;return {...b,score};})
    .filter(b=>b.score>=2).sort((x,y)=>y.score-x.score||x.title.localeCompare(y.title));
  if(!hits.length)return {message:`None of your ${list.length} bookmarks match “${a.query}”. Try another word from the page’s title or its folder.`,kind:'clarify',evidence:{state:'unchanged',method:'bookmark-scan'}};
  const shown=hits.slice(0,8).map((b,i)=>`${i+1}. ${label(b)} — ${hostOf(b.url)}${b.folder?` · ${b.folder}`:''}`).join('\n');
  return {message:`${hits.length===1?'One bookmark matches':`${hits.length} bookmarks match`} “${a.query}”${hits.length>8?' (showing the best 8)':''}:\n${shown}\nSay “open ${hostOf(hits[0].url)}” to open one.`,kind:'website',evidence:{state:'verified',method:'bookmark-scan'}};
}

module.exports={fold,terms,stem,hostOf,parseBookmarkSearch,validateBookmarkSearchStep,runBookmarkSearch,parseSiteFind,validateSiteFindStep,readBookmarks,rank,purposeOf,runSiteFind,PURPOSES};
