'use strict';
const {clockTime}=require('./clock.cjs');
// File work inside folders the person connected in Access & extensions: make a
// folder, copy, rename, move, zip, extract, find recently changed files, and show a
// file in File Explorer. Rules that never bend:
//  - Talby never replaces an existing file and never deletes one. Undoing something
//    Talby created sends it to the Recycle Bin, so even that can be recovered.
//  - Creating needs "Read & create"; renaming and moving need "Read, create & organize".
//  - Every change is read back from disk before Talby says it is done.
//  - The undo list lives in memory only and holds the last 20 changes.
const fs=require('node:fs/promises'),{constants:FS}=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {segments,inside}=require('./folder-access.cjs');
const {writeZip,readZip,entryData}=require('./zip.cjs');
const {parseImageCommand,validateImageFields,editImage,LIMITS:IMAGE_LIMITS}=require('./images.cjs');
const {parseCsv,withSummary,makeXlsx}=require('./office-files.cjs');
const {chartData,buildChartSvg}=require('./charts.cjs');

const OPS=Object.freeze(['mkdir','copy','move','rename','zip','extract','recent','reveal','undo','open','search','duplicates','largest','number','sort','confirm','image','spreadsheet','chart','newfile']);
// Files Talby may open with their usual app. Programs, scripts and shortcuts are never opened.
const OPENABLE=new Set(['.pdf','.doc','.docx','.rtf','.odt','.txt','.md','.csv','.tsv','.json','.xls','.xlsx','.ods','.ppt','.pptx','.odp','.png','.jpg','.jpeg','.gif','.webp','.bmp','.heic','.svg','.mp3','.wav','.m4a','.flac','.ogg','.mp4','.mov','.mkv','.avi','.webm','.epub']);
const LIST_KINDS={pdf:'pdf',pdfs:'pdf','pdf files':'pdf',documents:'document',docs:'document','word documents':'document',spreadsheets:'spreadsheet','excel files':'spreadsheet',presentations:'presentation','slide decks':'presentation',images:'image',pictures:'image',photos:'photo',videos:'video','audio files':'audio','music files':'audio',recordings:'audio',csv:'csv',csvs:'csv','csv files':'csv','text files':'text','txt files':'text','markdown files':'text','zip files':'archive',zips:'archive',archives:'archive',powerpoints:'presentation','excel spreadsheets':'spreadsheet'};
const KIND_NAMES={pdf:'PDF',document:'document',spreadsheet:'spreadsheet',presentation:'presentation',image:'image',photo:'photo',video:'video',audio:'audio file',csv:'CSV file',text:'text file',archive:'archive'};
const KINDS=Object.freeze({presentation:['.pptx','.ppt','.odp','.key'],document:['.docx','.doc','.odt','.rtf','.pdf','.txt','.md'],spreadsheet:['.xlsx','.xls','.ods','.csv'],pdf:['.pdf'],image:['.png','.jpg','.jpeg','.gif','.webp','.bmp','.heic'],photo:['.jpg','.jpeg','.png','.heic','.webp'],video:['.mp4','.mov','.mkv','.avi','.webm'],audio:['.mp3','.wav','.m4a','.flac','.ogg'],csv:['.csv'],text:['.txt','.md'],archive:['.zip','.7z','.rar'],file:[]});
const KIND_WORDS={presentation:'presentation',presentations:'presentation',slides:'presentation',deck:'presentation',powerpoint:'presentation',document:'document',doc:'document',word:'document',spreadsheet:'spreadsheet',excel:'spreadsheet',sheet:'spreadsheet',pdf:'pdf',image:'image',picture:'image',photo:'photo',video:'video',recording:'audio',audio:'audio',csv:'csv',zip:'archive',archive:'archive',file:'file',παρουσιαση:'presentation',εγγραφο:'document',εγγραφο_:'document',υπολογιστικο:'spreadsheet',φωτογραφια:'photo',εικονα:'image',βιντεο:'video',αρχειο:'file'};
// Folders "sort by type" creates. Anything else goes to Other.
const SORT_GROUPS=Object.freeze([['Documents',['.doc','.docx','.odt','.rtf','.txt','.md']],['PDFs',['.pdf']],['Spreadsheets',['.xls','.xlsx','.ods','.csv','.tsv']],['Presentations',['.ppt','.pptx','.odp','.key']],['Images',['.png','.jpg','.jpeg','.gif','.webp','.bmp','.heic','.svg']],['Audio',['.mp3','.wav','.m4a','.flac','.ogg']],['Video',['.mp4','.mov','.mkv','.avi','.webm']],['Archives',['.zip','.7z','.rar','.tar','.gz']]]);
// Plain text files Talby can make from a sentence. Anything else would need its own app.
const TEXT_FILES=new Set(['.txt','.md','.csv','.tsv','.json','.log']);
const SEARCHABLE=new Set(['.txt','.md','.csv','.tsv','.json','.docx','.xlsx','.pdf']);
const RANK={read:0,create:1,organize:2};
const LIMITS=Object.freeze({copy:2*1024**3,zip:512*1024**2,zipFiles:5000,walk:20000,depth:6});
const fold=v=>String(v).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const clarify=message=>Object.assign(new Error(message),{notStarted:true,code:'clarify'});
const notFound=message=>Object.assign(new Error(message),{notStarted:true,code:'not_found'});

// ---- Parsing (English and Greek) -------------------------------------------
const strip=v=>v.trim().replace(/^(?:the|my|το|τον|την|τη|τα)\s+/i,'').replace(/^(?:φ[αά]κελο|αρχε[ιί]ο)\s+/i,'').replace(/^(?:file|folder|document)\s+(?:named|called)\s+/i,'').replace(/\s+(?:file|folder|αρχε[ιί]ο|φ[αά]κελο)$/i,'').trim();
// "this file", "that PDF", "αυτό το αρχείο": Talby can't see a selection yet, so it asks for the name.
const vague=v=>/^(?:this|that|it|these|those|αυτ[οόήη]|αυτ[οό] το|αυτ[οό]ν τον|αυτ[ήη] την)(?:\s|$)/i.test(v.trim());
function parseFileCommand(clean){
  if(typeof clean!=='string')return null;
  const t=clean.trim().replace(/[.!;]+$/,'');
  const s=fold(t);let m;
  const image=parseImageCommand(t);if(image)return image;
  if(/^undo (?:the |my )?(?:last )?(?:file|folder) (?:change|action|operation|move|rename|copy)$|^undo (?:the )?last (?:move|rename|copy)$|^put (?:the |that )?(?:file|folder) back$|^undo that (?:file )?(?:change|move|rename|copy)$|^αναιρεσε (?:την )?(?:τελευταια )?αλλαγη (?:στα )?αρχει(?:α|ου)$/.test(s))return {type:'files',op:'undo'};
  // Recently changed files.
  // "what files changed today", "which files did I change this week", "show files from today".
  if((m=s.match(/^(?:what|which) (?:files|documents) (?:did i |have i |were |was |got )?(?:change|changed|edit|edited|modify|modified|save|saved|touch|touched)(?: (today|yesterday|this week|recently|lately))?[?]?$|^(?:show|list)(?: me)? (?:the |my )?(?:files|documents) from (today|yesterday|this week)[?]?$/))){
    const when=m[1]||m[2]||'recently';
    return {type:'files',op:'recent',...(when==='today'?{days:0}:when==='yesterday'?{days:1,only:true}:when==='this week'?{days:7}:{days:3})};
  }
  if((m=s.match(/^(?:show|list|find)(?: me)? (?:the |my )?(?:files|documents) (?:i |that i |i've |i have )?(?:edited|changed|modified|worked on|saved)(?: (today|yesterday|this week|recently|lately|in the last (\d{1,2}) days))?(?: in (.{1,60}))?$|^(?:show|list)(?: me)? (?:my )?recent(?:ly (?:edited|changed|modified))? files(?: in (.{1,60}))?$/))){
    const when=m[1]||'recently',days=m[2]?Number(m[2]):null;const folder=m[3]||m[4];
    const range=days?{days}:when==='today'?{days:0}:when==='yesterday'?{days:1,only:true}:when==='this week'?{days:7}:{days:3};
    return {type:'files',op:'recent',...range,...(folder?{folder:folder.trim()}:{})};
  }
  // Downloads: "what did I download today", "open the file I just downloaded".
  const q=s.replace(/\s*\?$/,'');
  if(/^(?:where is|where's) (?:my |the )?(?:latest|last|most recent|newest) download$/.test(q))return {type:'files',op:'recent',folder:'downloads',days:3};
  if((m=q.match(/^(?:what|which files?) (?:did|have) i (?:just )?download(?:ed)?(?: (today|yesterday|this week|recently|lately))?$|^(?:show|list)(?: me)? (?:my |the )?(?:recent|latest|newest) downloads$|^(?:show|list)(?: me)? (?:what|the files?) i (?:just )?downloaded(?: (today|yesterday|this week|recently|lately))?$/))){
    const when=m[1]||m[2]||'recently';
    return {type:'files',op:'recent',folder:'downloads',...(when==='today'?{days:0}:when==='yesterday'?{days:1,only:true}:when==='this week'?{days:7}:{days:3})};
  }
  // "Show the latest file in downloads": the newest downloads, listed (nothing is opened).
  if(/^(?:show|list) (?:me )?(?:the |my )?(?:latest|newest|last|most recent) (?:files?|items?|things?) (?:in|from) (?:my |the )?downloads(?: folder)?$/.test(q))return {type:'files',op:'recent',folder:'downloads',days:3};
  if(/^open (?:my |the )?(?:latest|last|most recent|newest) download(?:ed file)?$|^open (?:the file|what) i (?:just )?downloaded$/.test(q))return {type:'files',op:'open',kind:'file',folder:'downloads'};
  // "Open the last file I worked on": the newest changed file in the folders Talby can see.
  if(/^(?:re-?open|open) (?:the |my )?(?:last|latest|most recent) (?:file|document) i (?:edited|changed|saved|worked on|was working on)$/.test(q))return {type:'files',op:'open',kind:'file'};
  // Files of one kind: "find all PDFs in my Downloads folder", "show me the spreadsheets I saved this week".
  if((m=s.match(/^(?:find|show|list|get)(?: me)?(?: all)?(?: (?:the|my))?(?: all)?(?: (?:recent|latest|newest))? (pdfs?|pdf files|documents|docs|word documents|spreadsheets|excel files|presentations|slide decks|images|pictures|photos|videos|audio files|music files|recordings|csvs?|csv files|text files|txt files|markdown files|zip files|zips|archives|powerpoints|excel spreadsheets)(?: (?:i (?:saved|got|downloaded|changed|edited)|from)(?: (today|yesterday|this week|recently|lately|in the last (\d{1,2}) days))?)?(?: (?:in|from|on) (?:my |the )?(.{1,60}?)(?: folder)?)?$/))){
    // “Show me my photos” opens the Pictures folder (known-folder); only a filter or a place lists files.
    if(!(!m[4]&&!m[2]&&!m[3]&&!/\b(?:all|recent|latest|newest)\b/.test(s)&&/^(?:photos|pictures|images|documents|docs|videos)$/.test(m[1]))){
    const kind=LIST_KINDS[m[1]],when=m[2],days=m[3]?Number(m[3]):null,folder=m[4]&&(t.match(/ (?:in|from|on) (?:my |the )?(.{1,60}?)(?: folder)?$/i)?.[1]||m[4]);
    const range=days?{days}:when==='today'?{days:0}:when==='yesterday'?{days:1,only:true}:when==='this week'?{days:7}:when?{days:3}:{};
    if(!/^(?:files?|computer|pc|laptop|drive|disk)$/i.test(folder||''))return {type:'files',op:'recent',kind,...range,...(folder?{folder:folder.trim()}:{})};
    return {type:'files',op:'recent',kind,...range};
  }
  }
  if((m=s.match(/^(?:δειξε|βρες)(?: μου)? (?:τα )?αρχεια που (?:αλλαξα|επεξεργαστηκα|αποθηκευσα)(?: (σημερα|χθες|χτες|αυτη την εβδομαδα|προσφατα))?$/))){const w=m[1]||'προσφατα';return {type:'files',op:'recent',...(w==='σημερα'?{days:0}:/^χθες|^χτες/.test(w)?{days:1,only:true}:/εβδομαδα/.test(w)?{days:7}:{days:3})};}
  // Show a file in File Explorer.
  if((m=t.match(/^(?:show me where|where is|where's) (.{1,120}?) (?:is )?(?:stored|saved|located|kept)(?: in (?:the )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^(?:show|reveal|open the folder (?:of|for)|show the folder (?:of|for)) (.{1,120}?) in (?:file )?explorer$/i))||(m=t.match(/^(?:show|reveal) (?:me )?(.{1,120}?\.[a-z0-9]{1,8}) in (?:its|the|a) folder$|^(?:open|show(?: me)?) the folder (?:that (?:has|holds|contains)|containing|with) (.{1,120}?\.[a-z0-9]{1,8})$|^(?:which|what) folder (?:is|has) (.{1,120}?\.[a-z0-9]{1,8})(?: in)? ?\??$|^(?:show|reveal) (?:me )?(this|that) file in (?:its|the) folder$|^open the folder (?:of|for) (this|that) file$/i))&&(m=[m[0],m[1]||m[2]||m[3]||(m[4]||m[5])+' file'])||(m=t.match(/^(?:δε[ιί]ξε μου )?π[οό][υύ] (?:ε[ιί]ναι|βρ[ιί]σκεται) (?:το |η |ο )?(.{1,120}?\.[a-z0-9]{1,8})$/i))){
    if(vague(m[1]))return {type:'clarify',message:'Which file? Say its name, for example “Show me where report.pdf is stored”.',clarification:{kind:'command'}};
    return {type:'files',op:'reveal',name:strip(m[1]),...(m[2]?{folder:strip(m[2])}:{})};
  }
  // Confirm a previewed batch change.
  if(/^(?:go ahead(?: with (?:the )?(?:renaming|numbering|sorting|file changes|it))?|yes,? (?:rename|sort|number) them|confirm (?:the )?(?:file changes|renaming|sorting))$|^προχωρα(?: με (?:τη μετονομασια|την ταξινομηση|τις αλλαγες))?$/.test(s))return {type:'files',op:'confirm'};
  // "open the last file I downloaded" is the newest item in Downloads.
  if(/^open (?:the |my )?(?:last|latest|newest|most recent) (?:file|thing|item|document) (?:i|you|we) (?:downloaded|saved|got)$/.test(s))return {type:'files',op:'open',kind:'file',folder:'downloads'};
  // Open: "open my latest presentation", "open budget.xlsx".
  if((m=s.match(/^open (?:my |the )?(?:latest|last|most recent|newest|recent) ([a-z]+?)s?(?: (?:in|from) (.{1,60}))?$|^ανοιξε (?:την |το )?(?:τελευταια|τελευταιο|πιο προσφατη|πιο προσφατο) ([α-ω]+)$/))){
    const kind=KIND_WORDS[m[1]||m[3]];if(kind)return {type:'files',op:'open',kind,...(m[2]?{folder:strip(m[2])}:{})};
  }
  if((m=t.match(/^(?:open|[αά]νοιξε)(?: (?:the|my|το|την))? (.{1,120}?\.([a-z0-9]{2,5}))(?: (?:in|στον φ[αά]κελο|στο) (?:the |my )?(?:folder )?(.{1,60}))?$/i))&&OPENABLE.has('.'+m[2].toLowerCase()))return {type:'files',op:'open',name:m[1].trim(),...(m[3]?{folder:strip(m[3])}:{})};
  // Search inside files: "find the document that mentions the Talby roadmap".
  if((m=t.match(/^(?:find|show me|which are|which is|search for)(?: the| my| all)? (?:documents?|files?|notes?|spreadsheets?) (?:that|which|where I)? ?(?:mentions?|contains?|talks? about|says?|wrote about|mentioned) (.{2,100}?)(?: in (?:the |my )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^(?:which|what) (?:document|file) (?:mentions|contains|talks about) (.{2,100}?)(?: in (?:the |my )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^search (?:my |the )?(?:files|documents|folders?) for (.{2,100}?)(?: in (?:the |my )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^β[ρρ][εέ]ς (?:το |τα )?(?:[εέ]γγραφ[οα]|αρχε[ιί][οα]) που (?:αναφ[εέ]ρ(?:ει|ουν)|περι[εέ]χ(?:ει|ουν)|μιλ[αά](?:ει|νε) για) (.{2,100}?)(?: (?:στον φ[αά]κελο|στο) (.{1,60}))?$/i))){
    return {type:'files',op:'search',query:m[1].replace(/^["“]|["”]$/g,'').trim(),...(m[2]?{folder:strip(m[2])}:{})};
  }
  // "find files named invoice", "find invoice files", "search for files called invoice": by name.
  if((m=t.match(/^(?:find|locate|show me|search for|look for)(?: me)?(?: all| any| the| my)? (?:files?|documents?) (?:named|called|with|containing|that start with|starting with) ["“]?([\p{L}\d][\p{L}\d' ._-]{0,60}?)["”]?(?: in (?:the |my )?(?:folder )?(.{1,60}))?$/iu))||(m=t.match(/^(?:find|locate|look for|search for)(?: me)?(?: the| my| a) (?:file|document) (?:called |named )?([\p{L}\d][\p{L}\d' ._-]{1,40}?)(?: in (?:the |my )?(?:folder )?(.{1,60}))?$/iu))||(m=t.match(/^(?:find|locate|show me|search for|look for)(?: me)?(?: all| any| the| my)? ([\p{L}\d][\p{L}\d' ._-]{1,40}?) (?:files|documents)(?: in (?:the |my )?(?:folder )?(.{1,60}))?$/iu))){
    const q=m[1].trim();
    if(!/^(?:large|big|biggest|largest|recent|new|old|all|duplicate|same|my|the|these|those|some|any|text|pdf|image|picture|photo|video|word|excel|music)$/i.test(q))return {type:'files',op:'search',query:q.replace(/^name\s+/i,''),...(m[2]?{folder:strip(m[2])}:{})};
  }
  // "find my resume", "where is my tax return file", "find budget.xlsx": by name or content in connected folders.
  if((m=t.match(/^(?:find|locate|where(?:'s| is)) (?:my ([\p{L}\d][\p{L}\d' -]{1,40}?)(?: (?:file|document|doc|pdf|spreadsheet))?|the ([\p{L}\d][\p{L}\d' -]{1,40}?) (?:file|document|doc|pdf|spreadsheet))$/iu))&&(m[1]=m[1]||m[2])&&!/^(?:phone|keys?|wallet|car|location|ip(?: address)?|mouse|cursor|way|voice|password|glasses|charger|device|computer|pc|laptop|tv|remote|order|package|friends?|family|mom|dad)$/i.test(m[1].trim())||(m=t.match(/^(?:find|locate|where(?:'s| is)) (?:the file |my file )?([\w ()-]{1,80}\.(?:pdf|docx?|xlsx?|csv|txt|md|json|pptx?))$/i)))
    return {type:'files',op:'search',query:m[1].trim()};
  // "find large files", "what's taking up space": the biggest files in the connected folders, nothing deleted.
  if((m=t.match(/^(?:find|show|list|what are)(?: me)?(?: my| the)? (?:large|largest|big|biggest|huge|largest)(?: files| documents| videos)?(?: (?:in|inside) (?:the |my |this )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^what(?:'s| is) (?:taking up|using|eating)(?: all)?(?: (?:the|my))? (?:space|storage|disk space)(?: (?:in|inside) (?:the |my |this )?(?:folder )?(.{1,60}))?$/i))){
    if(m[1]&&(vague(m[1])||/^(?:folder|φ[αά]κελο)$/i.test(strip(m[1]))))return {type:'files',op:'largest'};
    return {type:'files',op:'largest',...(m[1]?{name:strip(m[1])}:{})};
  }
  if((m=t.match(/^(?:find|show|look for)(?: me)?(?: any| the)? duplicates?(?: (?:documents?|files?|photos?|images?|copies))?(?: (?:in|inside) (?:the |my |this )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^(?:find|show)(?: me)? duplicate (?:documents|files|photos|images)(?: (?:in|inside) (?:the |my |this )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^β[ρρ][εέ]ς (?:τα )?διπλ[οό]τυπα(?: αρχε[ιί]α)?(?: (?:στον φ[αά]κελο|στο) (.{1,60}))?$/i))){
    if(m[1]&&(vague(m[1])||/^(?:folder|φ[αά]κελο)$/i.test(strip(m[1]))))return {type:'files',op:'duplicates'};
    return {type:'files',op:'duplicates',...(m[1]?{name:strip(m[1])}:{})};
  }
  // Number files: "rename the images in Holiday using sequential numbers", "number the photos in Holiday".
  if((m=t.match(/^(?:rename|number) (?:the |all the |all )?(images|photos|pictures|files|documents)(?: in| inside) (?:the |my )?(?:folder )?(.{1,60}?)(?: (?:using|with) (?:sequential |consecutive )?numbers)?$/i))||(m=t.match(/^(?:rename|number) (these|those) (images|photos|pictures|files)/i))||((m=t.match(/^(?:αρ[ιί]θμησε|μετον[οό]μασε με αριθμο[υύ]ς) (?:τις |τα )?(φωτογραφ[ιί]ες|εικ[οό]νες|αρχε[ιί]α) (?:στον φ[αά]κελο |στο )(.{1,60})$/i))&&(m=[m[0],/αρχε/i.test(m[1])?'files':'photos',m[2]]))){
    if(/^(?:these|those)$/i.test(m[1]))return {type:'clarify',message:'Which folder are they in? Say, for example, “Number the photos in Holiday”.',clarification:{kind:'command'}};
    return {type:'files',op:'number',name:strip(m[2]),kind:/image|photo|picture/i.test(m[1])?'images':'all'};
  }
  if((m=t.match(/^(?:organi[sz]e|sort|tidy up|tidy|clean up|clean out|arrange) (?:the |all the |my )?(?:documents|files)?(?: in)? ?(?:the |my )?(?:folder )?(.{1,60}?)(?: by (?:file )?type)?$/i))&&(/ by (?:file )?type$/i.test(t)||/^(?:downloads|desktop|documents|pictures)(?: folder)?$/i.test(strip(m[1])))||(m=t.match(/^(?:organi[sz]e|sort) (these|those) (?:documents|files) by (?:file )?type$/i))||(m=t.match(/^(?:ταξιν[οό]μησε|οργ[αά]νωσε) (?:τα αρχε[ιί]α )?(?:στον φ[αά]κελο |στο )?(.{1,60}?) (?:αν[αά]|κατ[αά]) τ[υύ]πο$/i))){
    if(!m[1]||/^(?:these|those)\b/i.test(m[1]))return {type:'clarify',message:'Which folder should I sort? Say, for example, “Sort Downloads by type”.',clarification:{kind:'command'}};
    return {type:'files',op:'sort',name:strip(m[1].replace(/^(?:documents|files) in /i,''))};
  }
  // New text file: "create a text file called meeting notes", "make a note called Ideas in Work that says call Anna".
  // A plain "make a note that …" stays a quick note; naming it makes it a file of its own.
  if((m=t.match(/^(?:please )?(?:create|make|start|add|new)(?: me)?(?: an?)?(?: new| blank| empty)? (text file|txt file|markdown file|document|doc|note|file) (?:called|named|titled) ["“]?(.{1,100}?)["”]?(?: (?:in|inside) (?:the |my )?(?:folder )?(.{1,60}?))?(?:(?: that says| saying| with the text| containing| with)[:,]? ["“]?(.{1,6000}?)["”]?)?$/i))){
    if(vague(m[2]))return {type:'clarify',message:'What should the new file be called? Say, for example, “Create a text file called meeting notes”.',clarification:{kind:'command'}};
    let name=m[2].trim();if(/^markdown/i.test(m[1])&&!path.extname(name))name+='.md';
    return {type:'files',op:'newfile',name,...(m[3]?{folder:strip(m[3])}:{}),...(m[4]&&m[4].trim()?{text:m[4].trim()}:{})};
  }
  // Make a folder: "create a folder called Talby Research in Projects".
  if(/^(?:please )?(?:create|make|add)(?: me)?(?: a)?(?: new)? folder[.!]?$/i.test(t))
    return {type:'clarify',message:'What should I call it, and where should it go? Try “Create a folder called Projects in Documents”.',clarification:{kind:'command'}};
  // "create a new folder on the desktop called X": the place may come before or after the name.
  if((m=t.match(/^(?:please )?(?:create|make|add|new)(?: me)?(?: a)?(?: new)? folder (?:on|in|inside|under) (?:the |my )?(?:folder )?(.{1,40}?) (?:called|named|titled) (.{1,80}?)$/i))){
    if(vague(m[2]))return {type:'clarify',message:'What should the new folder be called? Say, for example, “Create a folder called Taxes on the desktop”.',clarification:{kind:'command'}};
    return {type:'files',op:'mkdir',name:strip(m[2]),folder:strip(m[1].replace(/\s+folder$/i,''))};
  }
  if((m=t.match(/^(?:create|make|add|new)(?: me)?(?: a)?(?: new)? folder (?:called|named|titled) (.{1,80}?)(?: (?:in|inside|on) (?:the |my )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^(?:δημιο[υύ]ργησε|φτι[αά]ξε)(?: (?:ενα|έναν|ένα))?(?: νέο| νεο)? φ[αά]κελο (?:με [οό]νομα |που (?:να )?λ[εέ]γεται )?(.{1,80}?)(?: (?:στον|στο) (?:φ[αά]κελο )?(.{1,60}))?$/i)))
    return {type:'files',op:'mkdir',name:strip(m[1]),...(m[2]?{folder:strip(m[2])}:{})};
  // Rename: "rename budget.xlsx to Final Budget (in Projects)".
  if((m=t.match(/^rename (.{1,120}?) (?:to|as) (.{1,120}?)(?: in (?:the |my )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^μετον[οό]μασε (.{1,120}?) σε (.{1,120}?)(?: (?:στον|στο) (?:φ[αά]κελο )?(.{1,60}))?$/i))){
    if(vague(m[1]))return {type:'clarify',message:'Which file should I rename? Say its name, for example “Rename budget.xlsx to Final Budget”.',clarification:{kind:'command'}};
    return {type:'files',op:'rename',name:strip(m[1]),to:m[2].trim().replace(/^["“]|["”]$/g,''),...(m[3]?{folder:strip(m[3])}:{})};
  }
  // Copy / move: "copy report.pdf to Archive", "move notes.txt from Inbox to Projects".
  if((m=t.match(/^(copy|duplicate|move) (.{1,120}?)(?: from (?:the |my )?(?:folder )?(.{1,60}?))? (?:in)?to (?:the |my )?(?:folder )?(.{1,60})$/i))||(m=t.match(/^(αντ[ιί]γραψε|μετακ[ιί]νησε) (.{1,120}?)(?: απ[οό] (?:τον |το )?(?:φ[αά]κελο )?(.{1,60}?))? (?:στον|στο|στη|στην) (?:φ[αά]κελο )?(.{1,60})$/i))){
    const move=/^(?:move|μετακ)/i.test(fold(m[1]));const name=strip(m[2]);
    // "copy that to my clipboard", "move the meeting to Friday", "move this window to the left" are not file requests.
    if(/clipboard|προχειρο|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|next week|\bleft\b|\bright\b|screen|monitor|display|αριστερα|δεξια|οθονη|δευτερα|αυριο/i.test(fold(m[4]))||/\b(?:window|meeting|appointment|event|call|παραθυρο|ραντεβου|συναντηση)\b/i.test(fold(m[2])))return null;
    if(vague(m[2]))return {type:'clarify',message:`Which file should I ${move?'move':'copy'}? Say its name.`,clarification:{kind:'command'}};
    return {type:'files',op:move?'move':'copy',name,to:strip(m[4]),...(m[3]?{folder:strip(m[3])}:{})};
  }
  if((m=t.match(/^(?:compress|zip(?: up)?) (.{1,120}?)(?: (?:in)?to a zip(?: file)?)?(?: in (?:the |my )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^συμπ[ιί]εσε (.{1,120}?)(?: σε zip)?(?: (?:στον|στο) (?:φ[αά]κελο )?(.{1,60}))?$/i))){
    if(vague(m[1]))return {type:'clarify',message:'Which file or folder should I compress? Say its name.',clarification:{kind:'command'}};
    return {type:'files',op:'zip',name:strip(m[1]),...(m[2]?{folder:strip(m[2])}:{})};
  }
  if((m=t.match(/^(?:extract|unzip|unpack) (.{1,120}?)(?: in (?:the |my )?(?:folder )?(.{1,60}))?$/i))||(m=t.match(/^(?:αποσυμπ[ιί]εσε|εξ[αά]γαγε|ξεζ[ιί]παρε) (.{1,120}?)(?: (?:στον|στο) (?:φ[αά]κελο )?(.{1,60}))?$/i))){
    if(vague(m[1]))return {type:'clarify',message:'Which ZIP file should I extract? Say its name.',clarification:{kind:'command'}};
    return {type:'files',op:'extract',name:strip(m[1]),...(m[2]?{folder:strip(m[2])}:{})};
  }
  return null;
}

const textField=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max&&!/[\x00-\x1f]/.test(v);
function validateFileStep(step){
  if(!step||step.type!=='files')return null;
  if(!OPS.includes(step.op))throw new Error('This file action is not supported.');
  const allowed={mkdir:['name','folder'],copy:['name','to','folder'],move:['name','to','folder'],rename:['name','to','folder'],zip:['name','folder'],extract:['name','folder'],recent:['days','only','folder','kind'],reveal:['name','folder'],undo:[],
    open:['name','kind','folder'],search:['query','folder'],duplicates:['name','folder'],largest:['name','folder'],number:['name','kind','folder'],sort:['name','folder'],confirm:[],image:['name','folder','edit','degrees','width','height','percent','format'],spreadsheet:['name','folder'],chart:['name','folder'],newfile:['name','folder','text']}[step.op];
  const keys=Object.keys(step).filter(k=>!['type','op'].includes(k));
  if(keys.some(k=>!allowed.includes(k)))throw new Error('Invalid file action.');
  const out={type:'files',op:step.op};
  const optionalName=['open','duplicates','largest'].includes(step.op);
  if(allowed.includes('name')&&(!optionalName||step.name!==undefined)){if(!textField(step.name,120))throw new Error('Name the file or folder in up to 120 characters.');out.name=step.name.trim();}
  if(step.op==='open'){if(step.kind!==undefined){if(!Object.hasOwn(KINDS,step.kind)||out.name)throw new Error('Name a file or a kind of file, not both.');out.kind=step.kind;}else if(!out.name)throw new Error('Name the file to open.');}
  if(step.op==='number'){if(!['images','all'].includes(step.kind))throw new Error('Choose images or all files.');out.kind=step.kind;}
  if(step.op==='search'){if(!textField(step.query,100))throw new Error('Say what the file mentions, in up to 100 characters.');out.query=step.query.trim();}
  if(allowed.includes('to')){if(!textField(step.to,120))throw new Error('Name the destination in up to 120 characters.');out.to=step.to.trim();}
  if(step.folder!==undefined){if(!textField(step.folder,60)||/["\\/]/.test(step.folder))throw new Error('Name a connected folder using its name in Access & extensions.');out.folder=step.folder.trim();}
  if(step.op==='newfile'&&step.text!==undefined){if(typeof step.text!=='string'||!step.text.trim()||step.text.length>6000||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(step.text))throw new Error('Keep the file text to 6,000 characters.');out.text=step.text;}
  if(step.op==='image')validateImageFields(step,out);
  if(['spreadsheet','chart'].includes(step.op)&&!/\.(?:csv|tsv)$/i.test(out.name))throw new Error('Choose a CSV or TSV file.');
  if(step.op==='recent'&&step.kind!==undefined){if(!Object.hasOwn(KIND_NAMES,step.kind))throw new Error('Choose a kind of file.');out.kind=step.kind;}
  if(step.op==='recent'&&!(step.kind!==undefined&&step.days===undefined&&step.only===undefined)){if(!Number.isInteger(step.days)||step.days<0||step.days>90)throw new Error('Choose up to 90 days.');out.days=step.days;if(step.only!==undefined){if(step.only!==true)throw new Error('Invalid file action.');out.only=true;}}
  return out;
}

// ---- Execution ----------------------------------------------------------------
const plural=(n,word)=>`${n.toLocaleString('en-US')} ${word}${n===1?'':'s'}`;
async function sha256(file){const h=crypto.createHash('sha256');const handle=await fs.open(file,'r');try{for await(const chunk of handle.createReadStream())h.update(chunk);}finally{await handle.close().catch(()=>{});}return h.digest('hex');}
async function exists(p){try{await fs.lstat(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
// "Report.pdf" -> "Report (2).pdf" until a free name turns up. Never reuses a name.
async function freeName(dir,base){const ext=path.extname(base),stem=ext?base.slice(0,-ext.length):base;
  for(let i=1;i<=99;i++){const name=i===1?base:`${stem} (${i})${ext}`;if(!await exists(path.join(dir,name)))return name;}
  throw new Error('Too many files with that name already. Rename some first.');}
function singleName(value){const parts=segments(value);if(parts.length!==1)throw new Error('Use a plain name without slashes.');return parts[0];}
const verified={state:'verified',method:'file-read-back'};

class FileOperations{
  // trash/reveal are kept under other names so they never shadow the reveal and undo actions.
  constructor({access,trash,reveal,open,readDocument,images,renderChart,now=()=>Date.now()}){Object.assign(this,{access,trashFile:trash,revealFile:reveal,openFile:open,readDocument,images,renderChart,now});this.journal=[];this.pending=null;}
  async folderFor(scope,label,need){
    let folder;
    if(label){folder=await this.access.folder(scope,label).catch(()=>null);if(!folder)throw clarify(`“${label}” isn’t a connected folder. Connect it in Access & extensions, or name one you’ve connected.`);}
    else{
      const {folders=[]}=await this.access.view(scope);const fit=folders.filter(f=>RANK[f.mode]>=RANK[need]);
      if(!folders.length)throw clarify('Connect a folder in Access & extensions first. Talby only works with files in folders you choose.');
      if(fit.length!==1)throw clarify(fit.length?`Which folder? Add “in ${fit[0].label}” or another connected folder’s name.`:need==='organize'?'Renaming and moving need “Read, create & organize” access. Change a folder’s access in Access & extensions.':'This needs “Read & create” access. Change a folder’s access in Access & extensions.');
      folder=await this.access.folder(scope,fit[0].id);
    }
    if(RANK[folder.mode]<RANK[need])throw Object.assign(new Error(need==='organize'?`Renaming and moving in ${folder.label} needs “Read, create & organize” access. Change it in Access & extensions.`:`${folder.label} is read only. Choose “Read & create” in Access & extensions.`),{code:'resource-permission',notStarted:true});
    return folder;
  }
  // Finds a file or folder by relative path, else by unique name anywhere inside (depth 6).
  async locate(folder,name,{directory=false,file=false,signal}={}){
    const clean=name.replace(/^["“]|["”]$/g,'').trim();
    try{const parts=segments(clean.replace(/\\/g,'/'));const target=await this.access.resolve(folder,parts);const st=await fs.lstat(target);
      if((!file||st.isFile())&&(!directory||st.isDirectory()))return {target,relative:parts.join('/'),stat:st};}catch(e){if(signal?.aborted)throw e;}
    const want=fold(clean),wantStem=fold(path.parse(clean).name),hits=[];let seen=0;
    const walk=async(dir,rel,depth)=>{
      if(depth>LIMITS.depth||hits.length>6)return;let handle;try{handle=await fs.opendir(dir);}catch{return;}
      try{for await(const e of handle){signal?.throwIfAborted();if(++seen>LIMITS.walk)break;if(e.isSymbolicLink())continue;
        const r=rel?rel+'/'+e.name:e.name,n=fold(e.name);
        const kindOk=(!file||e.isFile())&&(!directory||e.isDirectory());
        if(kindOk&&(n===want||(!path.extname(clean)&&fold(path.parse(e.name).name)===wantStem)))hits.push(r);
        if(e.isDirectory())await walk(path.join(dir,e.name),r,depth+1);}}
      finally{await handle.close().catch(()=>{});}
    };
    await walk(folder.root,'',1);
    if(!hits.length)throw notFound(`I couldn’t find “${clean}” in ${folder.label}.`);
    if(hits.length>1)throw clarify(`More than one match for “${clean}” in ${folder.label}: ${hits.slice(0,5).join(', ')}. Say the full name, for example “${hits[0]}”.`);
    const parts=hits[0].split('/'),target=await this.access.resolve(folder,parts);
    return {target,relative:hits[0],stat:await fs.lstat(target)};
  }
  // The destination of a copy or move: another connected folder, or a folder inside this one.
  async destination(scope,source,to,signal){
    const other=await this.access.folder(scope,to).catch(()=>null);
    if(other){if(RANK[other.mode]<1)throw Object.assign(new Error(`${other.label} is read only. Choose “Read & create” in Access & extensions.`),{code:'resource-permission',notStarted:true});return {folder:other,dir:other.root,label:other.label};}
    const found=await this.locate(source,to,{directory:true,signal});
    return {folder:source,dir:found.target,label:found.relative};
  }
  remember(scope,entry){this.journal.push({scope,at:this.now(),...entry});if(this.journal.length>20)this.journal.shift();}

  async run(scope,action,{signal}={}){
    const a=validateFileStep(action);signal?.throwIfAborted();
    const run={mkdir:this.mkdir,copy:this.copy,move:this.move,rename:this.rename,zip:this.zip,extract:this.extract,recent:this.recent,reveal:this.reveal,undo:this.undo,
      open:this.open,search:this.search,duplicates:this.duplicates,largest:this.largest,number:this.number,sort:this.sort,confirm:this.confirm,image:this.image,spreadsheet:this.spreadsheet,chart:this.chart,newfile:this.newfile}[a.op];
    return run.call(this,scope,a,signal);
  }
  async mkdir(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'create');const name=singleName(a.name);
    const target=await this.access.resolve(folder,[name],{missingLeaf:true});signal?.throwIfAborted();
    try{await fs.mkdir(target);}catch(e){if(e.code==='EEXIST')throw Object.assign(new Error(`${folder.label} already has something called “${name}”.`),{notStarted:true});throw e;}
    const st=await fs.lstat(target);if(!st.isDirectory())throw Object.assign(new Error('The new folder could not be verified.'),{mayHaveRun:true});
    this.remember(scope,{op:'created',path:target,directory:true,label:`${folder.label}/${name}`});
    return {message:`Created the folder “${name}” in ${folder.label}.`,kind:'file',evidence:verified};
  }
  // Exclusive create of a plain text file. A taken name gets " (2)" instead of replacing anything.
  async newfile(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'create');let name=singleName(a.name);
    const ext=path.extname(name).toLowerCase();
    if(!ext)name+='.txt';
    else if(!TEXT_FILES.has(ext))throw Object.assign(new Error(`Talby makes plain text files (.txt, .md or .csv), not ${ext} files. Leave the ending off for a .txt file.`),{notStarted:true});
    const dir=await this.access.resolve(folder,[],{});const free=await freeName(dir,name);
    const target=await this.access.resolve(folder,[free],{missingLeaf:true});signal?.throwIfAborted();
    const body=a.text?a.text.replace(/\r?\n/g,'\r\n')+'\r\n':'';
    try{await fs.writeFile(target,body,{flag:'wx'});}catch(e){if(e.code==='EEXIST')throw Object.assign(new Error(`“${free}” appeared in ${folder.label} just now. Try again.`),{notStarted:true});throw e;}
    if(await fs.readFile(target,'utf8')!==body)throw Object.assign(new Error('The new file could not be verified. Check the folder.'),{mayHaveRun:true});
    this.remember(scope,{op:'created',path:target,hash:crypto.createHash('sha256').update(body).digest('hex'),label:free});
    return {message:`Created “${free}” in ${folder.label}${a.text?' with your text':''}${free!==name?`, because “${name}” was taken`:''}. Say “Open ${free}” to edit it.`,kind:'file',evidence:verified};
  }
  async copy(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'read');const src=await this.locate(folder,a.name,{file:true,signal});
    if(src.stat.size>LIMITS.copy)throw Object.assign(new Error('Talby copies files up to 2 GB.'),{notStarted:true});
    const dest=await this.destination(scope,folder,a.to,signal);
    if(dest.folder===folder&&RANK[folder.mode]<1)throw Object.assign(new Error(`${folder.label} is read only. Choose “Read & create” in Access & extensions.`),{code:'resource-permission',notStarted:true});
    const name=await freeName(dest.dir,path.basename(src.target)),target=path.join(dest.dir,name);
    await fs.copyFile(src.target,target,FS.COPYFILE_EXCL);
    if(await sha256(src.target)!==await sha256(target))throw Object.assign(new Error('The copy doesn’t match the original. Check it before using it.'),{mayHaveRun:true});
    const hash=await sha256(target);
    this.remember(scope,{op:'created',path:target,hash,label:name});
    return {message:`Copied ${path.basename(src.target)} to ${dest.label}${name!==path.basename(src.target)?` as “${name}”, because that name was taken`:''}. The copy matches the original.`,kind:'file',evidence:verified};
  }
  async rename(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'organize');const src=await this.locate(folder,a.name,{signal});
    let name=singleName(a.to);const ext=path.extname(src.target);
    if(src.stat.isFile()&&ext&&!path.extname(name))name+=ext;   // "rename it to Final Report" keeps .docx
    const dir=path.dirname(src.target),target=path.join(dir,name);
    if(name===path.basename(src.target))throw Object.assign(new Error(`It’s already called “${name}”.`),{notStarted:true});
    const caseOnly=fold(name)===fold(path.basename(src.target));
    if(!caseOnly&&await exists(target))throw Object.assign(new Error(`“${name}” already exists there. Talby never replaces files, so choose another name.`),{notStarted:true});
    signal?.throwIfAborted();
    const before=await fs.lstat(src.target,{bigint:true});await fs.rename(src.target,target);
    const after=await fs.lstat(target,{bigint:true});
    if(after.ino!==before.ino||after.size!==before.size)throw Object.assign(new Error('The rename could not be verified. Check the folder.'),{mayHaveRun:true});
    this.remember(scope,{op:'moved',from:src.target,to:target,ino:String(after.ino),label:name});
    return {message:`Renamed ${path.basename(src.target)} to “${name}”.`,kind:'file',evidence:verified};
  }
  async move(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'organize');const src=await this.locate(folder,a.name,{signal});
    const dest=await this.destination(scope,folder,a.to,signal);const name=path.basename(src.target),target=path.join(dest.dir,name);
    if(src.stat.isDirectory()&&inside(src.target,dest.dir))throw Object.assign(new Error('A folder can’t be moved inside itself.'),{notStarted:true});
    if(path.dirname(src.target)===dest.dir)throw Object.assign(new Error(`${name} is already in ${dest.label}.`),{notStarted:true});
    if(await exists(target))throw Object.assign(new Error(`${dest.label} already has a “${name}”. Talby never replaces files. Rename one of them first.`),{notStarted:true});
    signal?.throwIfAborted();
    const before=await fs.lstat(src.target,{bigint:true});
    try{await fs.rename(src.target,target);}
    catch(e){
      if(e.code!=='EXDEV'||!src.stat.isFile())throw e;
      // Different drive: copy, check the copy, then send the original to the Recycle Bin.
      await fs.copyFile(src.target,target,FS.COPYFILE_EXCL);
      if(await sha256(src.target)!==await sha256(target))throw Object.assign(new Error('The moved copy doesn’t match the original, so the original was kept.'),{mayHaveRun:true});
      await this.trashFile(src.target);
      this.remember(scope,{op:'created',path:target,hash:await sha256(target),label:name,note:'The original is in the Recycle Bin.'});
      return {message:`Moved ${name} to ${dest.label}. It was on another drive, so Talby copied it, checked the copy, and put the original in the Recycle Bin.`,kind:'file',evidence:verified};
    }
    const after=await fs.lstat(target,{bigint:true});
    if(after.ino!==before.ino||await exists(src.target))throw Object.assign(new Error('The move could not be verified. Check both folders.'),{mayHaveRun:true});
    this.remember(scope,{op:'moved',from:src.target,to:target,ino:String(after.ino),label:name});
    return {message:`Moved ${name} to ${dest.label}.`,kind:'file',evidence:verified};
  }
  async zip(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'create');const src=await this.locate(folder,a.name,{signal});
    const entries=[];let total=0;const base=path.basename(src.target);
    const add=async(file,rel)=>{const st=await fs.lstat(file);if(st.isSymbolicLink())return;
      if(st.isDirectory()){entries.push({name:rel+'/',directory:true,mtime:st.mtime});const handle=await fs.opendir(file);try{for await(const e of handle){signal?.throwIfAborted();await add(path.join(file,e.name),rel+'/'+e.name);}}finally{await handle.close().catch(()=>{});}return;}
      if(!st.isFile())return;
      total+=st.size;if(total>LIMITS.zip||entries.length>LIMITS.zipFiles)throw Object.assign(new Error('Talby compresses up to 512 MB or 5,000 files at a time.'),{notStarted:true});
      entries.push({name:rel,data:await fs.readFile(file),mtime:st.mtime});};
    await add(src.target,base);
    const files=entries.filter(e=>!e.directory).length;
    const bytes=writeZip(entries);
    const dir=path.dirname(src.target),name=await freeName(dir,(src.stat.isFile()?path.parse(base).name:base)+'.zip'),target=path.join(dir,name);
    signal?.throwIfAborted();
    await fs.writeFile(target,bytes,{flag:'wx'});
    // Read the archive back and check every file's checksum.
    const back=await fs.readFile(target),listed=readZip(back);
    if(listed.length!==entries.length||listed.filter(e=>!e.directory).some(e=>{entryData(back,e);return false;}))throw Object.assign(new Error('The ZIP could not be verified.'),{mayHaveRun:true});
    this.remember(scope,{op:'created',path:target,hash:crypto.createHash('sha256').update(back).digest('hex'),label:name});
    return {message:`Compressed ${base} into “${name}” (${plural(files,'file')}, ${(back.length/1024/1024).toFixed(back.length<1048576?2:1)} MB). Every file in it checks out.`,kind:'file',evidence:verified};
  }
  async extract(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'create');const name=/\.zip$/i.test(a.name)?a.name:a.name+'.zip';
    const src=await this.locate(folder,name,{file:true,signal});
    const buf=await fs.readFile(src.target);const entries=readZip(buf);
    const parent=path.dirname(src.target),dirName=await freeName(parent,path.parse(src.target).name),out=path.join(parent,dirName);
    await fs.mkdir(out);let files=0;
    this.remember(scope,{op:'created',path:out,directory:true,label:dirName,extracted:true});
    try{
      for(const e of entries){
        signal?.throwIfAborted();const target=path.join(out,...e.parts);
        if(!inside(out,target))throw new Error('This ZIP contains an unsafe path.');
        if(e.directory){await fs.mkdir(target,{recursive:true});continue;}
        await fs.mkdir(path.dirname(target),{recursive:true});
        const data=entryData(buf,e);await fs.writeFile(target,data,{flag:'wx'});
        const back=await fs.readFile(target);if(!back.equals(data))throw new Error(`“${e.name}” could not be verified.`);
        files++;
      }
    }catch(error){throw Object.assign(error,{mayHaveRun:true,message:`${error.message} Talby stopped. What was extracted so far is in “${dirName}”; say “Undo the last file change” to move it to the Recycle Bin.`});}
    return {message:`Extracted ${plural(files,'file')} from ${path.basename(src.target)} into the new folder “${dirName}”. Each file was checked against the archive.`,kind:'file',evidence:verified};
  }
  async recent(scope,a,signal){
    const {folders=[]}=await this.access.view(scope);
    const chosen=a.folder?[await this.folderFor(scope,a.folder,'read')]:await Promise.all(folders.map(f=>this.access.folder(scope,f.id).catch(()=>null))).then(list=>list.filter(Boolean));
    if(!chosen.length)throw clarify('Connect a folder in Access & extensions first. Talby only looks in folders you choose.');
    const ext=a.kind?new Set(KINDS[a.kind]):null,dated=a.days!==undefined;
    const now=new Date(this.now()),start=dated?new Date(now.getFullYear(),now.getMonth(),now.getDate()-a.days).getTime():-Infinity,end=a.only?new Date(now.getFullYear(),now.getMonth(),now.getDate()-a.days+1).getTime():Infinity;
    const hits=[];let seen=0,capped=false;
    for(const folder of chosen){
      const walk=async(dir,rel,depth)=>{if(depth>LIMITS.depth)return;let handle;try{handle=await fs.opendir(dir);}catch{return;}
        try{for await(const e of handle){signal?.throwIfAborted();if(++seen>LIMITS.walk){capped=true;break;}if(e.isSymbolicLink()||e.name.startsWith('~$'))continue;const full=path.join(dir,e.name),r=rel?rel+'/'+e.name:e.name;
          if(e.isDirectory()){if(!/^(?:node_modules|\.git)$/.test(e.name))await walk(full,r,depth+1);continue;}
          if(!e.isFile()||ext&&!ext.has(path.extname(e.name).toLowerCase()))continue;const st=await fs.stat(full).catch(()=>null);if(st&&st.mtimeMs>=start&&st.mtimeMs<end)hits.push({folder:folder.label,relative:r,at:st.mtimeMs});}}
        finally{await handle.close().catch(()=>{});}};
      await walk(folder.root,'',1);
    }
    hits.sort((x,y)=>y.at-x.at);
    const when=!dated?'':a.days===0?'today':a.only&&a.days===1?'yesterday':`in the last ${plural(a.days,'day')}`;
    const noun=a.kind?KIND_NAMES[a.kind]:'file',nouns=noun+'s';
    const where=chosen.length===1?chosen[0].label:`your ${chosen.length} connected folders`;
    if(!hits.length)return {message:`No ${nouns} in ${where}${when?` changed ${when}`:''}.${capped?' Talby stopped after checking 20,000 items.':''}`,kind:'file',evidence:verified};
    const fmt=t=>clockTime(t,{weekday:'short'});
    return {message:`${plural(hits.length,noun)} in ${where}${when?` changed ${when}`:''}${hits.length>20?', newest 20 shown':''}:\n`+hits.slice(0,20).map((h,i)=>`${i+1}. ${chosen.length>1?h.folder+'/':''}${h.relative} · ${fmt(h.at)}`).join('\n')+(capped?'\nTalby stopped after checking 20,000 items.':''),kind:'file',evidence:verified};
  }
  async reveal(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'read');const found=await this.locate(folder,a.name,{signal});
    await this.revealFile(found.target);
    return {message:`${path.basename(found.target)} is in ${folder.label}${path.dirname(found.relative)!=='.'?'/'+path.dirname(found.relative):''}. Opened it in File Explorer.`,kind:'file',evidence:{state:'handoff',method:'file-read-back'}};
  }
  // Every file under the chosen folders (no links), for open-latest, search and duplicates.
  async walkFiles(folders,{signal,depth=LIMITS.depth,filter=()=>true}={}){
    const out=[];let seen=0,capped=false;
    for(const folder of folders){
      const walk=async(dir,rel,d)=>{if(d>depth||capped)return;let handle;try{handle=await fs.opendir(dir);}catch{return;}
        try{for await(const e of handle){signal?.throwIfAborted();if(++seen>LIMITS.walk){capped=true;break;}if(e.isSymbolicLink()||e.name.startsWith('~$'))continue;
          const full=path.join(dir,e.name),r=rel?rel+'/'+e.name:e.name;
          if(e.isDirectory()){if(!/^(?:node_modules|\.git)$/.test(e.name))await walk(full,r,d+1);continue;}
          if(e.isFile()&&filter(e.name))out.push({folder,relative:r,full});}}
        finally{await handle.close().catch(()=>{});}};
      await walk(folder.root,'',1);
    }
    return {files:out,capped};
  }
  async chosenFolders(scope,label){
    if(label)return [await this.folderFor(scope,label,'read')];
    const {folders=[]}=await this.access.view(scope);
    const list=(await Promise.all(folders.map(f=>this.access.folder(scope,f.id).catch(()=>null)))).filter(Boolean);
    if(!list.length)throw clarify('Connect a folder in Access & extensions first. Talby only looks in folders you choose.');
    return list;
  }
  async open(scope,a,signal){
    let target,label;
    if(a.name){
      const folders=await this.chosenFolders(scope,a.folder);let found=null,lastError;
      for(const folder of folders){try{found=await this.locate(folder,a.name,{file:true,signal});label=folder.label;break;}catch(e){lastError=e;if(e.code==='clarify')throw e;}}
      if(!found)throw lastError;target=found.target;
    }else{
      const exts=KINDS[a.kind];const {files}=await this.walkFiles(await this.chosenFolders(scope,a.folder),{signal,filter:n=>(exts.length?exts:[...OPENABLE]).includes(path.extname(n).toLowerCase())});
      if(!files.length)throw notFound(`I couldn’t find a ${a.kind} in your connected folders.`);
      const dated=await Promise.all(files.map(async f=>({...f,at:(await fs.stat(f.full).catch(()=>({mtimeMs:0}))).mtimeMs})));
      dated.sort((x,y)=>y.at-x.at);target=dated[0].full;label=dated[0].folder.label;
    }
    const ext=path.extname(target).toLowerCase();
    if(!OPENABLE.has(ext))throw Object.assign(new Error(`Talby doesn’t open ${ext||'that kind of'} files, so programs and scripts can’t be started by voice.`),{notStarted:true});
    const error=await this.openFile(target);if(error)throw new Error(`Windows couldn’t open it: ${error}`);
    return {message:`Opened ${path.basename(target)} from ${label}.`,kind:'file',evidence:{state:'handoff',method:'file-read-back'}};
  }
  async search(scope,a,signal){
    const folders=await this.chosenFolders(scope,a.folder);const want=fold(a.query.replace(/^(?:the|a|an|τον|την|το|τη|τα|τους|τις|του|της)\s+/i,''));
    const {files,capped}=await this.walkFiles(folders,{signal,filter:n=>SEARCHABLE.has(path.extname(n).toLowerCase())});
    const hits=[];let checked=0,skipped=0;
    for(const f of files.slice(0,2000)){
      signal?.throwIfAborted();
      // A file whose name matches counts without reading it: "find my resume" finds Resume 2026.pdf.
      if(fold(path.basename(f.relative)).includes(want)){hits.push({f,snippet:null});if(hits.length>=10)break;continue;}
      let text;try{text=(await this.access.read(scope,f.folder.id,f.relative,signal)).text;}catch{skipped++;continue;}
      checked++;const idx=fold(text).indexOf(want);if(idx<0)continue;
      const start=Math.max(0,idx-60);hits.push({f,snippet:text.slice(start,idx+want.length+60).replace(/\s+/g,' ').trim()});
      if(hits.length>=10)break;
    }
    const where=folders.length===1?folders[0].label:`your ${folders.length} connected folders`;
    const note=(skipped?` ${plural(skipped,'file')} couldn’t be read.`:'')+(capped||files.length>2000?' Talby stopped after the first 2,000 files.':'')+'';
    if(!hits.length)return {message:`No document in ${where} is named or mentions “${a.query}”. Searched ${plural(checked,'file')} (text, Markdown, CSV, JSON, PDF, Word and Excel).${note}`,kind:'file',evidence:verified};
    return {message:`${hits.length===10?'First 10 files':plural(hits.length,'file')} mentioning “${a.query}”:\n`+hits.map((h,i)=>`${i+1}. ${folders.length>1?h.f.folder.label+'/':''}${h.f.relative}${h.snippet===null?' (name matches)':`: “…${h.snippet}…”`}`).join('\n')+'\n'+note.trim(),kind:'file',evidence:verified};
  }
  // Rotate / resize / convert: the edited picture is saved as a new file beside the original.
  async image(scope,a,signal){
    if(!this.images)throw new Error('Picture editing is unavailable here.');
    const folder=await this.folderFor(scope,a.folder,'create');const src=await this.locate(folder,a.name,{file:true,signal});
    if(src.stat.size>IMAGE_LIMITS.bytes)throw Object.assign(new Error('Talby edits pictures up to 50 MB.'),{notStarted:true});
    const ext=path.extname(src.target).toLowerCase(),bytes=await fs.readFile(src.target);signal?.throwIfAborted();
    const picture=this.images.decode(bytes);
    if(picture.width*picture.height>IMAGE_LIMITS.pixels)throw Object.assign(new Error('This picture is too large to edit (over 80 megapixels).'),{notStarted:true});
    const {image,format,suffix}=editImage(picture,a,ext);
    const data=this.images.encode(image,format);signal?.throwIfAborted();
    const dir=path.dirname(src.target),stem=path.basename(src.target,path.extname(src.target));
    const name=await freeName(dir,`${suffix?`${stem} (${suffix})`:stem}${format==='png'?'.png':ext==='.jpeg'&&format==='jpeg'?'.jpeg':'.jpg'}`),target=path.join(dir,name);
    await fs.writeFile(target,data,{flag:'wx'});
    // Read the new file back from disk and check it opens at the expected size.
    const check=this.images.decode(await fs.readFile(target));
    if(check.width!==image.width||check.height!==image.height)throw Object.assign(new Error('The new picture could not be verified. Check it before using it.'),{mayHaveRun:true});
    this.remember(scope,{op:'created',path:target,hash:await sha256(target),label:name});
    const what=a.edit==='rotate'?`Rotated ${path.basename(src.target)} ${a.degrees===180?'by 180°':a.degrees===90?'90° to the right':'90° to the left'}`:a.edit==='resize'?`Resized ${path.basename(src.target)} from ${picture.width}×${picture.height} to ${image.width}×${image.height}`:`Converted ${path.basename(src.target)} to ${format==='png'?'PNG':'JPEG'}`;
    return {message:`${what}. Saved as “${name}” beside the original, which wasn’t changed.${format==='jpeg'&&a.edit==='convert'?' Transparent areas became white.':''}`,kind:'file',evidence:verified};
  }
  // Reads a CSV/TSV table from a folder that allows new files.
  async table(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'create');const src=await this.locate(folder,a.name,{file:true,signal});
    const file=await this.access.read(scope,folder.id,src.relative,signal);const rows=parseCsv(file.text);
    if(rows.length<2)throw Object.assign(new Error(`${path.basename(src.target)} has no rows to use.`),{notStarted:true});
    return {folder,src,rows};
  }
  async saveNew(scope,dir,base,data){
    const name=await freeName(dir,base),target=path.join(dir,name);await fs.writeFile(target,data,{flag:'wx'});
    const back=await fs.readFile(target);if(!back.equals(data))throw Object.assign(new Error('The new file could not be verified. Check it before using it.'),{mayHaveRun:true});
    this.remember(scope,{op:'created',path:target,hash:await sha256(target),label:name});return name;
  }
  // "Turn sales.csv into an Excel file": a new .xlsx with Total, Average, Min and Max formulas.
  async spreadsheet(scope,a,signal){
    const {src,rows}=await this.table(scope,a,signal);const stem=path.basename(src.target,path.extname(src.target));
    const summary=withSummary(rows),added=summary.length>rows.length;
    const x=makeXlsx([{name:stem.slice(0,31),rows:summary}],{title:stem,now:this.now()});
    const name=await this.saveNew(scope,path.dirname(src.target),`${stem}.xlsx`,x.data);
    return {message:`Made “${name}” from ${path.basename(src.target)}: ${plural(rows.length-1,'row')}${added?`, with Total, Average, Min and Max formulas under each number column`:''}. The original wasn’t changed.`,kind:'file',evidence:verified};
  }
  // "Create a chart from sales.csv": a PNG bar chart saved beside the table.
  async chart(scope,a,signal){
    const {src,rows}=await this.table(scope,a,signal);const stem=path.basename(src.target,path.extname(src.target));
    const data=chartData(rows);const svg=buildChartSvg({title:stem,...data});
    let name,png=null;
    if(this.renderChart){png=await this.renderChart(svg,{width:1200,height:720});signal?.throwIfAborted();
      if(this.images){const check=this.images.decode(png);if(check.width<600||check.height<300)throw Object.assign(new Error('The chart picture could not be verified.'),{mayHaveRun:false});}}
    name=await this.saveNew(scope,path.dirname(src.target),`${stem} chart${png?'.png':'.svg'}`,png||Buffer.from(svg,'utf8'));
    return {message:`Made a bar chart of ${data.series.map(s=>s.name).join(', ')} by ${data.labels.length} rows${data.truncated?` (first ${data.labels.length} of ${data.rows})`:''}. Saved as “${name}” beside ${path.basename(src.target)}.`,kind:'file',evidence:verified};
  }
  // Reads a named file from the connected folders (any read mode) for "summarize report.pdf".
  async readNamed(scope,a,signal){
    const folders=await this.chosenFolders(scope,a.folder);let lastError;
    for(const folder of folders){
      let found;try{found=await this.locate(folder,a.name,{file:true,signal});}catch(e){lastError=e;if(e.code==='clarify')throw e;continue;}
      return this.access.read(scope,folder.id,found.relative,signal);
    }
    throw lastError||Object.assign(new Error(`I couldn’t find ${a.name} in your connected folders.`),{notStarted:true});
  }
  async duplicates(scope,a,signal){
    let folders=await this.chosenFolders(scope,a.folder),roots=null;
    if(a.name){const folder=folders.length===1?folders[0]:await this.folderFor(scope,undefined,'read').catch(()=>null);
      const named=await this.access.folder(scope,a.name).catch(()=>null);
      if(named)folders=[named];else{const base=folder||folders[0];const found=await this.locate(base,a.name,{directory:true,signal});roots={folder:base,dir:found.target,label:found.relative};}}
    const scan=roots?[{...roots.folder,root:roots.dir}]:folders;
    const {files}=await this.walkFiles(scan,{signal});
    const bySize=new Map();for(const f of files.slice(0,5000)){const st=await fs.stat(f.full).catch(()=>null);if(!st||st.size===0)continue;(bySize.get(st.size)||bySize.set(st.size,[]).get(st.size)).push({...f,size:st.size});}
    const groups=[];
    for(const same of bySize.values()){if(same.length<2)continue;const byHash=new Map();for(const f of same){signal?.throwIfAborted();const h=await sha256(f.full);(byHash.get(h)||byHash.set(h,[]).get(h)).push(f);}for(const g of byHash.values())if(g.length>1)groups.push(g);}
    const where=roots?roots.label:folders.length===1?folders[0].label:`your ${folders.length} connected folders`;
    if(!groups.length)return {message:`No duplicate files in ${where}. Checked ${plural(Math.min(files.length,5000),'file')} by their exact contents.`,kind:'file',evidence:verified};
    groups.sort((x,y)=>y[0].size*y.length-x[0].size*x.length);
    const wasted=groups.reduce((n,g)=>n+g[0].size*(g.length-1),0);
    return {message:`${plural(groups.length,'set')} of identical files in ${where} (${(wasted/1048576).toFixed(1)} MB in extra copies). Talby hasn’t deleted anything:\n`+groups.slice(0,10).map((g,i)=>`${i+1}. ${g.map(f=>f.relative).join('  =  ')}`).join('\n'),kind:'file',evidence:verified};
  }
  async largest(scope,a,signal){
    let folders=await this.chosenFolders(scope,a.folder),roots=null;
    if(a.name){const named=await this.access.folder(scope,a.name).catch(()=>null);
      if(named)folders=[named];else{const base=folders[0];const found=await this.locate(base,a.name,{directory:true,signal});roots={folder:base,dir:found.target,label:found.relative};}}
    const {files,capped}=await this.walkFiles(roots?[{...roots.folder,root:roots.dir}]:folders,{signal});
    const sized=[];for(const f of files.slice(0,20000)){signal?.throwIfAborted();const st=await fs.stat(f.full).catch(()=>null);if(st?.size)sized.push({...f,size:st.size});}
    const where=roots?roots.label:folders.length===1?folders[0].label:`your ${folders.length} connected folders`;
    if(!sized.length)return {message:`There are no files in ${where}.`,kind:'file',evidence:verified};
    sized.sort((x,y)=>y.size-x.size);const top=sized.slice(0,10),total=sized.reduce((n,f)=>n+f.size,0),topTotal=top.reduce((n,f)=>n+f.size,0);
    const size=b=>b>=1073741824?(b/1073741824).toFixed(1)+' GB':b>=1048576?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';
    return {message:`The ${top.length===1?'largest file':top.length+' largest files'} in ${where} (${size(topTotal)} of ${size(total)}${capped?', in the first files Talby checked':''}). Talby hasn’t deleted anything:\n`+top.map((f,i)=>`${i+1}. ${f.relative} · ${size(f.size)}`).join('\n')+'\n\nSay “Show '+path.basename(top[0].relative)+' in File Explorer” to look at one.',kind:'file',evidence:verified};
  }
  // Batch changes are shown first and only run after "Go ahead" (within 2 minutes).
  async number(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'organize');const dir=await this.locate(folder,a.name,{directory:true,signal});
    const images=new Set(KINDS.image);
    const entries=(await fs.readdir(dir.target,{withFileTypes:true})).filter(e=>e.isFile()&&!e.isSymbolicLink()&&(a.kind!=='images'||images.has(path.extname(e.name).toLowerCase())));
    if(!entries.length)throw notFound(`There are no ${a.kind==='images'?'images':'files'} directly inside ${dir.relative}.`);
    if(entries.length>500)throw Object.assign(new Error('Talby numbers up to 500 files at a time.'),{notStarted:true});
    const stats=await Promise.all(entries.map(async e=>({name:e.name,at:(await fs.stat(path.join(dir.target,e.name))).mtimeMs})));
    stats.sort((x,y)=>x.at-y.at||x.name.localeCompare(y.name));
    const base=path.basename(dir.target),width=Math.max(3,String(stats.length).length);
    const moves=stats.map((s,i)=>({from:path.join(dir.target,s.name),to:path.join(dir.target,`${base} ${String(i+1).padStart(width,'0')}${path.extname(s.name).toLowerCase()}`)})).filter(m=>m.from!==m.to);
    return this.preview(scope,moves,`Numbering ${plural(stats.length,'file')} in ${dir.relative} by date taken or modified, oldest first`);
  }
  async sort(scope,a,signal){
    const folder=await this.folderFor(scope,a.folder,'organize');
    const named=fold(a.name)===fold(folder.label)?{target:folder.root,relative:folder.label}:await this.locate(folder,a.name,{directory:true,signal});
    const entries=(await fs.readdir(named.target,{withFileTypes:true})).filter(e=>e.isFile()&&!e.isSymbolicLink()&&!e.name.startsWith('~$')&&!e.name.startsWith('.'));
    if(!entries.length)throw notFound(`There are no loose files directly inside ${named.relative}.`);
    if(entries.length>1000)throw Object.assign(new Error('Talby sorts up to 1,000 files at a time.'),{notStarted:true});
    const group=n=>(SORT_GROUPS.find(([,exts])=>exts.includes(path.extname(n).toLowerCase()))||['Other'])[0];
    const moves=entries.map(e=>({from:path.join(named.target,e.name),to:path.join(named.target,group(e.name),e.name),mkdir:path.join(named.target,group(e.name))}));
    const counts={};for(const m of moves)counts[path.basename(m.mkdir)]=(counts[path.basename(m.mkdir)]||0)+1;
    return this.preview(scope,moves,`Sorting ${plural(moves.length,'file')} in ${named.relative} into ${Object.entries(counts).map(([k,n])=>`${k} (${n})`).join(', ')}`);
  }
  async preview(scope,moves,summary){
    const clash=[];for(const m of moves)if(await exists(m.to)&&fold(m.to)!==fold(m.from))clash.push(path.basename(m.to));
    if(clash.length)throw Object.assign(new Error(`Some names are already taken (${clash.slice(0,3).join(', ')}). Talby never replaces files, so nothing was changed.`),{notStarted:true});
    if(!moves.length)return {message:'Everything already has the right name. Nothing to change.',kind:'file',evidence:{state:'verified',method:'file-read-back'}};
    this.pending={scope,moves,summary,at:this.now()};
    const sample=moves.slice(0,6).map(m=>`${path.basename(m.from)} → ${path.relative(path.dirname(m.from),m.to)}`).join('\n');
    return {message:`${summary}. Nothing has changed yet:\n${sample}${moves.length>6?`\n…and ${moves.length-6} more`:''}\nSay “Go ahead” within 2 minutes to do it.`,kind:'file',evidence:{state:'handoff',method:'file-read-back'}};
  }
  async confirm(scope,_a,signal){
    const p=this.pending;
    if(!p||p.scope!==scope||this.now()-p.at>120000){this.pending=null;throw Object.assign(new Error('There’s no file change waiting for your go-ahead. Ask again, and I’ll show you the plan first.'),{notStarted:true});}
    this.pending=null;const done=[],made=[];
    try{
      for(const m of p.moves){
        signal?.throwIfAborted();
        if(m.mkdir&&!await exists(m.mkdir)){await fs.mkdir(m.mkdir,{recursive:true});made.push(m.mkdir);}
        if(await exists(m.to)&&fold(m.to)!==fold(m.from))throw new Error(`“${path.basename(m.to)}” appeared meanwhile.`);
        // Two-step rename so "a.jpg → b.jpg, b.jpg → c.jpg" chains never clash.
        const tmp=m.from+'.talby-'+crypto.randomUUID().slice(0,8);await fs.rename(m.from,tmp);done.push({from:m.from,to:tmp});
      }
      for(const [i,m] of p.moves.entries()){await fs.rename(done[i].to,m.to);done[i].to=m.to;}
    }catch(error){
      // Put back everything already moved.
      for(const d of done.reverse())await fs.rename(d.to,d.from).catch(()=>{});
      for(const dir of made.reverse())await fs.rmdir(dir).catch(()=>{});
      throw Object.assign(new Error(`${error.message} Talby put every file back, so nothing changed.`),{mayHaveRun:false,notStarted:true});
    }
    for(const m of p.moves)if(!await exists(m.to))throw Object.assign(new Error('The change could not be verified. Check the folder.'),{mayHaveRun:true});
    this.remember(scope,{op:'batch',moves:p.moves.map(m=>({from:m.from,to:m.to})),made,label:plural(p.moves.length,'file')});
    return {message:`Done. ${p.summary.replace(/^Numbering|^Sorting/,w=>w==='Numbering'?'Numbered':'Sorted')}. Say “Undo the last file change” to put them back.`,kind:'file',evidence:verified};
  }
  async undo(scope){
    let i=this.journal.length-1;while(i>=0&&this.journal[i].scope!==scope)i--;
    if(i<0)throw Object.assign(new Error('There is no file change to undo in this session.'),{notStarted:true});
    const entry=this.journal[i];
    if(entry.op==='batch'){
      const blocked=[];for(const m of entry.moves)if(!await exists(m.to)||(await exists(m.from)&&fold(m.from)!==fold(m.to)))blocked.push(path.basename(m.to));
      if(blocked.length)throw Object.assign(new Error(`Some files changed since (${blocked.slice(0,3).join(', ')}), so Talby left everything as it is.`),{notStarted:true});
      const tmp=[];for(const m of entry.moves){const t=m.to+'.talby-undo';await fs.rename(m.to,t);tmp.push(t);}
      for(const [k,m] of entry.moves.entries())await fs.rename(tmp[k],m.from);
      // Folders the change made (Images, PDFs…) go too, but only while they are still empty.
      for(const dir of [...(entry.made||[])].reverse())await fs.rmdir(dir).catch(()=>{});
      this.journal.splice(i,1);
      return {message:`Put ${entry.label} back as they were.`,kind:'file',evidence:verified};
    }
    if(entry.op==='moved'){
      const st=await fs.lstat(entry.to,{bigint:true}).catch(()=>null);
      if(!st||String(st.ino)!==entry.ino)throw Object.assign(new Error(`${entry.label} was changed or moved again since, so Talby left it alone.`),{notStarted:true});
      if(fold(entry.from)!==fold(entry.to)&&await exists(entry.from))throw Object.assign(new Error(`Something new is now at the old location, so Talby left ${entry.label} where it is.`),{notStarted:true});
      await fs.rename(entry.to,entry.from);this.journal.splice(i,1);
      if(!await exists(entry.from))throw Object.assign(new Error('The undo could not be verified.'),{mayHaveRun:true});
      return {message:`Put ${path.basename(entry.from)} back where it was.`,kind:'file',evidence:verified};
    }
    // Something Talby created: only if it is unchanged, and only to the Recycle Bin.
    if(!await exists(entry.path)){this.journal.splice(i,1);throw Object.assign(new Error(`${entry.label} is already gone.`),{notStarted:true});}
    if(entry.hash&&await sha256(entry.path)!==entry.hash)throw Object.assign(new Error(`${entry.label} was edited since Talby made it, so Talby left it alone.`),{notStarted:true});
    if(entry.directory&&!entry.extracted){const inside=await fs.readdir(entry.path);if(inside.length)throw Object.assign(new Error(`The folder ${entry.label} isn’t empty any more, so Talby left it alone.`),{notStarted:true});}
    await this.trashFile(entry.path);this.journal.splice(i,1);
    if(await exists(entry.path))throw Object.assign(new Error('The undo could not be verified.'),{mayHaveRun:true});
    return {message:`Moved ${entry.label} to the Recycle Bin.${entry.note?' '+entry.note:''}`,kind:'file',evidence:verified};
  }
}

module.exports={OPS,KINDS,parseFileCommand,validateFileStep,FileOperations};
