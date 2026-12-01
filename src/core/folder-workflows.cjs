'use strict';

const {parseTable}=require('./files.cjs');

const briefTitles={
  weekly:'Weekly brief',
  meeting:'Meeting brief',
  project:'Project brief',
  checklist:'Action checklist'
};
const briefOrder={
  weekly:['Updates','Decisions','Blockers','Action items','Other notes'],
  meeting:['Decisions','Blockers','Action items','Updates','Other notes'],
  project:['Updates','Blockers','Decisions','Action items','Other notes'],
  checklist:['Action items','Blockers','Decisions','Updates','Other notes']
};
const headingNames={
  Updates:/^(updates?|status|progress|highlights|shipped|ενημερωση|προοδος|εξελιξεις)$/,
  Decisions:/^(decisions?|agreements?|αποφαση|αποφασεις)$/,
  Blockers:/^(blockers?|risks?|issues?|open questions?|εμποδια|κινδυνοι|εκκρεμοτητες)$/,
  'Action items':/^(actions?( items?)?|next steps?|tasks?|to do|todo|ενεργειες|επομενα βηματα)$/
};
const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const compact=value=>value.replace(/\s+/g,' ').trim();
function excerpt(value,max){
  const text=compact(value);
  if(text.length<=max)return text;
  return text.slice(0,max-1).toWellFormed()+'…';
}
function headingKind(value){return Object.keys(headingNames).find(kind=>headingNames[kind].test(fold(value.trim())));}

function makeBrief(files,purpose){
  const groups=new Map(briefOrder[purpose].map(heading=>[heading,{heading,lines:[],omitted:0}]));
  let excerptCount=0;
  for(const file of files){
    const perGroup=new Map();
    let active='Other notes',fence;
    const lines=file.text.split(/\r\n|[\r\n]/);
    for(const [index,line] of lines.entries()){
      const source=line.trim();
      const marker=source.match(/^(`{3,}|~{3,})(.*)$/);
      if(fence){
        if(marker&&marker[1][0]===fence[0]&&marker[1].length>=fence.length&&!marker[2].trim())fence=undefined;
        continue;
      }
      if(marker){fence=marker[1];continue;}
      if(!source)continue;
      const markdownHeading=source.match(/^#{1,6}\s+(.+?)\s*#*$/);
      const field=source.match(/^([^:]{1,30}):\s*(.*)$/);
      const kind=headingKind(markdownHeading?.[1]??field?.[1]??source);
      if(markdownHeading||kind&&!field?.[2]){active=kind||'Other notes';continue;}
      const checkbox=source.match(/^[-*+]\s+\[([ xX])\]\s+(.+)$/);
      if(purpose==='checklist'&&checkbox?.[1].toLowerCase()==='x')continue;
      const category=kind||(checkbox?'Action items':active);
      const group=groups.get(category);
      const count=perGroup.get(category)||0;
      const original=kind?field[2]:checkbox?checkbox[2]:source.replace(/^[-*+]\s+/,'');
      if(group.lines.length>=12||count>=4){group.omitted++;continue;}
      const checked=checkbox?.[1].toLowerCase()==='x'?'Done · ':'';
      group.lines.push(`${checked}${excerpt(original,270)} [${file.relative} · line ${index+1}]`);
      perGroup.set(category,count+1);
      excerptCount++;
    }
  }
  if(!excerptCount)throw new Error('The selected folder has no usable note text. Add a TXT or Markdown note with updates, decisions, blockers or actions.');
  const sections=[...groups.values()].filter(group=>group.lines.length).map(({heading,lines,omitted})=>({
    heading,lines:omitted?[...lines,`${omitted} more excerpts in the source files.`]:lines
  }));
  sections.push({heading:'Sources',lines:[
    ...files.map(file=>file.relative),
    'Excerpts use the notes in this folder. Use a folder containing the relevant dates or meeting. Open the cited lines for full context.'
  ]});
  return {title:briefTitles[purpose],sections,excerptCount,sourceCount:files.length};
}

function indexTable(file,key){
  const table=parseTable(file.text,{allowEmpty:true,requireNamedColumns:true});
  const columns=new Map();
  for(const [index,label] of table.headers.entries()){
    const normalized=label.normalize('NFC').toLowerCase();
    if(columns.has(normalized))throw new Error('Column “'+excerpt(label,80)+'” appears more than once.');
    columns.set(normalized,{index,label});
  }
  const column=columns.get(key);
  if(!column)throw new Error('The key column is missing.');
  const rows=new Map();
  for(const [index,row] of table.rows.entries()){
    const id=row[column.index].trim().normalize('NFC');
    if(!id)throw new Error(`Data row ${index+1} has an empty key.`);
    if(rows.has(id))throw new Error(`The key “${excerpt(id,80)}” appears more than once.`);
    rows.set(id,row);
  }
  return {columns,rows};
}
function readTable(file,normalizedKey,key){
  try{return indexTable(file,normalizedKey);}
  catch(error){throw new Error(`${file.relative} · ${error.message} Key: ${key}.`,{cause:error});}
}
function diffSection(heading,total,lines){
  return {heading,lines:[
    ...lines,
    ...(total>lines.length?[`${total-lines.length} more rows in this category.`]:[])
  ]};
}
function reconcileTables(leftFile,rightFile,key){
  const normalizedKey=key.toLowerCase(),left=readTable(leftFile,normalizedKey,key),right=readTable(rightFile,normalizedKey,key);
  const columns=[...left.columns].filter(([id])=>id!==normalizedKey);
  const shared=columns.filter(([id])=>right.columns.has(id)).map(([id,column])=>({left:column,right:right.columns.get(id)}));
  if(!shared.length)throw new Error('The tables need at least one shared column besides the key.');
  const onlyLeft=columns.filter(([id])=>!right.columns.has(id)).map(([,column])=>column.label);
  const onlyRight=[...right.columns].filter(([id])=>!left.columns.has(id)).map(([,column])=>column.label);
  const changes=[],missingLeft=[],missingRight=[];
  const totals={matched:0,changed:0,onlyLeft:0,onlyRight:0};
  for(const [id,row] of left.rows){
    const other=right.rows.get(id);
    if(!other){
      totals.onlyLeft++;
      if(missingRight.length<24)missingRight.push(excerpt(id,120));
      continue;
    }
    const different=shared.filter(({left,right})=>row[left.index]!==other[right.index]);
    if(!different.length){totals.matched++;continue;}
    totals.changed++;
    if(changes.length>=24)continue;
    const details=different.slice(0,4).map(({left,right})=>`${excerpt(left.label,80)}: “${excerpt(row[left.index],90)}” → “${excerpt(other[right.index],90)}”`);
    if(different.length>details.length)details.push(`${different.length-details.length} more changed fields`);
    changes.push(`${excerpt(id,120)} · ${details.join(' · ')}`);
  }
  for(const id of right.rows.keys()){
    if(left.rows.has(id))continue;
    totals.onlyRight++;
    if(missingLeft.length<24)missingLeft.push(excerpt(id,120));
  }
  const sections=[{heading:'Summary',lines:[
    `Key column: ${key} · ${left.rows.size} rows in ${leftFile.relative} · ${right.rows.size} rows in ${rightFile.relative}`,
    `${totals.matched} unchanged · ${totals.changed} changed · ${totals.onlyLeft} only in the first file · ${totals.onlyRight} only in the second file`
  ]}];
  if(totals.changed)sections.push(diffSection('Changed rows',totals.changed,changes));
  if(totals.onlyLeft)sections.push(diffSection('Only in '+leftFile.relative,totals.onlyLeft,missingRight));
  if(totals.onlyRight)sections.push(diffSection('Only in '+rightFile.relative,totals.onlyRight,missingLeft));
  if(onlyLeft.length||onlyRight.length){
    const lines=[];
    for(const [file,labels] of [[leftFile,onlyLeft],[rightFile,onlyRight]]){
      if(labels.length)lines.push(`Only in ${file.relative}: ${labels.slice(0,12).map(label=>excerpt(label,80)).join(', ')}${labels.length>12?` and ${labels.length-12} more`:''}`);
    }
    sections.push({heading:'Unshared columns',lines});
  }
  sections.push({heading:'Comparison method',lines:['Rows are matched by the exact key after trimming spaces and normalizing Unicode. Shared columns are compared as text. Totals cover all rows. Row and field examples may be shortened.']});
  return {sections,totals};
}

module.exports={makeBrief,reconcileTables};
