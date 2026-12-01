'use strict';
const {segments}=require('./folder-access.cjs');
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const quoted='("(?:[^"\\\\]|\\\\.)*")';
const create=new RegExp('^(?:save|create|write) (?:a )?note '+quoted+' as '+quoted+' in (?:folder )?'+quoted+'[.!]?$','i');
const createGreek=new RegExp('^(?:αποθ[ηή]κευσε|γρ[αά]ψε|φτι[αά]ξε)(?: μια)? σημε[ιί]ωση '+quoted+' ως '+quoted+' στον φ[αά]κελο '+quoted+'[.!]?$','i');
const searchFiles=new RegExp('^find files matching '+quoted+' in (?:folder )?'+quoted+'[.!]?$','i');
const reportFolder=/^(?:create|make|generate|prepare) (?:a )?(?:combined|consolidated) (?:csv|table) (?:pdf )?report (?:from|for|in) (?:the )?(?:connected )?(?:folder )?(.+?)\s*$/i;
const searchFilesGreek=new RegExp('^βρες αρχε[ιί]α που ταιρι[αά]ζουν με '+quoted+' στον φ[αά]κελο '+quoted+'[.!]?$','i');
const reportFolderGreek=new RegExp('^φτι[αά]ξε ενια[ιί]α αναφορ[αά] csv απ[οό] τον φ[αά]κελο '+quoted+'[.!]?$','i');
const brief=/^(?:build|create|make|prepare|draft|generate) (?:an? |the )?(weekly (?:brief|update|status report)|meeting (?:brief|prep brief)|project brief|action checklist) (?:from|for|in) (?:the )?(?:connected )?(?:folder )?(.+)$/i;
const briefGreek=/^(?:φτι[αά]ξε|ετο[ιί]μασε|δημιο[υύ]ργησε) (?:μια )?(εβδομαδ(?:ια[ιί]α|[ιί]α) (?:αναφορ[αά]|ενημ[εέ]ρωση)|σ[υύ]νοψη συν[αά]ντησης|σ[υύ]νοψη [εέ]ργου|λ[ιί]στα ενεργει[ωώ]ν) απ[οό] (?:τον φ[αά]κελο )?(.+)$/i;
const tableFile='(' + quoted.slice(1,-1) + '|[^"\\r\\n]+?\\.(?:csv|tsv))';
const reconcile=new RegExp('^(?:reconcile|compare) '+tableFile+' (?:and|with) '+tableFile+' (?:by|using) (?:the )?(?:column )?(.+?) in (?:the )?(?:connected )?(?:folder )?(.+)$','i');
const reconcileGreek=new RegExp('^(?:σ[υύ]γκρινε|αντιπαρ[αά]βαλε) '+tableFile+' (?:και|με) '+tableFile+' (?:με β[αά]ση|με στ[ηή]λη) (.+?) στον φ[αά]κελο (.+)$','i');
function name(s){const text=s.trim().replace(/[.!]$/,'');if(text.startsWith('"'))return JSON.parse(text);return text;}
function workName(s){
  const text=s.trim().replace(/[.!?]+$/,'').trimEnd();
  return text.startsWith('"')?JSON.parse(text):text;
}
function parseFolderCommand(clean){
  const normalized=fold(clean).replace(/[.!?]+$/,'');
  if(/^(?:list|show)(?: my)? connected folders$|^(?:δειξε|δωσε)(?: μου)? τους συνδεδεμενους φακελους$/.test(normalized))return {type:'folder-connections'};
  const briefMatch=clean.match(brief)||clean.match(briefGreek);
  if(briefMatch){
    try{
      const kind=fold(briefMatch[1]);
      const purpose=/^(weekly|εβδομαδ)/.test(kind)?'weekly':/^(meeting|συνοψη συναντησης)/.test(kind)?'meeting':/^(action|λιστα)/.test(kind)?'checklist':'project';
      return validateFolderStep({type:'folder-brief',purpose,folder:workName(briefMatch[2])});
    }catch(error){return {type:'clarify',message:'Name the connected folder. Try “Create a weekly brief from Project”. '+error.message};}
  }
  let spokenFiles=clean;
  if(!clean.includes('"'))spokenFiles=clean
    .replace(/^reconcile(?=[\p{L}\d_-]+\.(?:csv|tsv)\s+(?:and|with) )/iu,'reconcile ')
    .replace(/\s+(?:dot|τελε[ιί]α)\s+(c\s*s\s*v|t\s*s\s*v)(?=\s+(?:and|with|by|using|και|με)\s)/gi,(_match,extension)=>'.'+extension.replace(/\s/g,'').toLowerCase());
  const comparison=clean.match(reconcile)||clean.match(reconcileGreek)||spokenFiles.match(reconcile)||spokenFiles.match(reconcileGreek);
  if(comparison){
    try{return validateFolderStep({type:'folder-reconcile',left:workName(comparison[1]),right:workName(comparison[2]),key:workName(comparison[3]),folder:workName(comparison[4])});}
    catch(error){return {type:'clarify',message:'Check the filenames, key column and folder. '+error.message};}
  }
  if(/^(?:reconcile (?:my |the |these )?(?:spreadsheets|tables|csvs|".+|.+\.(?:csv|tsv)\b)|συγκρινε .*\.(?:csv|tsv)\b)/i.test(normalized)){
    return {type:'clarify',message:'Name two CSV or TSV files, a key column and the connected folder. Try “Reconcile budget.csv and actual.csv by ID in Project”.'};
  }
  const search=clean.match(searchFiles)||clean.match(searchFilesGreek),report=clean.match(reportFolder)||clean.match(reportFolderGreek);
  if(search||report){try{return search?{type:'folder-find',query:JSON.parse(search[1]),folder:JSON.parse(search[2])}:{type:'folder-report',folder:name(report[1])};}catch{return {type:'clarify',message:'Put the connected folder name and any search term in double quotes.'};}}
  const saved=clean.match(create)||clean.match(createGreek);
  if(saved){try{return {type:'folder-create',text:JSON.parse(saved[1]),relative:JSON.parse(saved[2]),folder:JSON.parse(saved[3])};}catch{return {type:'clarify',message:'Use double quotes around the note, filename and connected folder name.'};}}
  const listing=normalized.match(/^(?:(?:list|show)(?: me)? (?:the )?files in(?: folder)?|(?:δειξε|εμφανισε)(?: μου)? τα αρχεια (?:στον|στο) φακελο)\s+/);
  if(listing){try{return {type:'folder-list',folder:name(clean.slice(listing[0].length))};}catch{return {type:'clarify',message:'Name the connected folder, for example: List files in "Project".'};}}
  // "read X in Work" (read only: "open X in Chrome" stays an app request) and Greek articles before file and folder.
  const read=clean.match(/^(?:read|open) (.+?) (?:from (?:the )?(?:connected )?(?:folder )?|in (?:the )?connected folder )(.+?)\s*[.!]?$/i)||clean.match(/^read (\S+\.[a-z0-9]{1,8}) in (?:the |my )?(?:folder )?(.+?)\s*[.!]?$/i)||clean.match(/^(?:δι[αά]βασε|[αά]νοιξε)(?: μου)? (?:(?:το|την|τη|τον|τα) )?(.+?) απ[οό] (?:(?:το|τον|την|τη) )?(?:φ[αά]κελο )?(.+?)\s*[.!]?$/i);
  if(read){try{const relative=name(read[1]);if(/^(?:open|[αά]νοιξε)\s/i.test(clean)&&!/[.][a-z0-9]{1,8}$/i.test(relative))return null;return {type:'folder-read',relative,folder:name(read[2])};}catch{return {type:'clarify',message:'Name the file and folder, for example: Read "report.csv" from "Project".'};}}
  return null;
}
function validateFolderStep(step){
  if(!['folder-connections','folder-list','folder-read','folder-create','folder-find','folder-report','folder-brief','folder-reconcile'].includes(step.type))return null;
  if(step.type==='folder-connections')return {type:step.type};
  if(typeof step.folder!=='string'||!step.folder.trim()||step.folder.length>60||/[\x00-\x1f"\\/]/.test(step.folder))throw new Error('Name a connected folder using its name in Access & extensions.');
  const out={type:step.type,folder:step.folder};
  if(['folder-read','folder-create'].includes(step.type)){if(typeof step.relative!=='string'||!step.relative.trim()||step.relative.length>240)throw new Error('Choose a relative filename inside the connected folder.');out.relative=step.relative;}
  if(step.type==='folder-find'){if(typeof step.query!=='string'||!step.query.trim()||step.query.length>100||/[\x00-\x1f]/.test(step.query))throw new Error('Enter a filename search term up to 100 characters.');out.query=step.query.trim();}
  if(step.type==='folder-create'){if(typeof step.text!=='string'||!step.text.trim()||step.text.length>6000)throw new Error('Enter a note up to 6,000 characters.');out.text=step.text;}
  if(step.type==='folder-brief'){
    if(!['weekly','meeting','project','checklist'].includes(step.purpose))throw new Error('Choose a weekly brief, meeting brief, project brief or action checklist.');
    out.purpose=step.purpose;
  }
  if(step.type==='folder-reconcile'){
    for(const field of ['left','right']){
      const parts=segments(step[field]);
      if(!/\.(csv|tsv)$/i.test(parts.at(-1)))throw new Error('Choose two CSV or TSV files.');
      out[field]=parts.join('/');
    }
    if(out.left.toLowerCase()===out.right.toLowerCase())throw new Error('Choose two different files.');
    if(typeof step.key!=='string'||!step.key.trim()||step.key.length>100||/[\x00-\x1f]/.test(step.key))throw new Error('Name the shared key column using up to 100 characters.');
    out.key=step.key.trim().normalize('NFC');
  }
  return out;
}
module.exports={parseFolderCommand,validateFolderStep};
