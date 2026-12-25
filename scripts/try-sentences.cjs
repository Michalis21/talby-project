#!/usr/bin/env node
'use strict';
// Where each sentence goes, with no AI and no app: node scripts/try-sentences.cjs "open notepad" …  or  --file list.txt
const fs=require('node:fs');
const {interpretRequest}=require('../src/core/request-routing.cjs'),ca=require('../src/core/cloud-actions.cjs');
function route(text){
  const intent=interpretRequest(text,{messages:[]}),goal=ca.cloudGoal(text,intent,{smart:true});
  if(['ai','blocked'].includes(intent.type)&&require('../src/core/blender-make.cjs').wants(text))return 'BLENDER  measurements from the AI, built by Talby’s own script';
  if(['ai','clarify','blocked'].includes(intent.type)&&require('../src/core/side-by-side.cjs').parse(text))return 'ON THIS PC  two windows side by side';
  if(goal)return `CLOUD ACTION  ${goal===text.trim()?'':'→ '+goal}`;
  if(intent.type==='ai')return ca.mayBeTask(text)?'ANSWER, or an action if the planner sees one':'ANSWER';
  if(intent.type==='clarify')return 'ASKS YOU  '+intent.message;
  if(intent.type==='blocked')return 'REFUSES  '+intent.message;
  const {type,...rest}=intent;return `ON THIS PC  ${type} ${JSON.stringify(rest).slice(0,110)}`;
}
if(require.main===module){
  const args=process.argv.slice(2),list=args[0]==='--file'?fs.readFileSync(args[1],'utf8').split('\n').map(x=>x.trim()).filter(Boolean):args;
  for(const s of list)console.log(`${s}\n    ${route(s)}`);
}
module.exports={route};
