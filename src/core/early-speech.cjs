'use strict';
// Talby answers out loud while it is still thinking (CAT-A362). Each sentence of a streamed answer is spoken as soon as
// it is complete, so the voice starts after the first sentence instead of after the last one. What is said early is
// always the beginning of what would have been read anyway; if the finished answer turns out different, it starts over.
const {speakableText,briefSpeech,sentencesOf,BRIEF_ENOUGH}=require('./speech-output.cjs');
const ABBREVIATION=/(?:^|\s)(?:mr|mrs|ms|dr|prof|st|vs|etc|e\.g|i\.e|approx|[ap]\.m|[ap]\. m|u\.s|u\.k|no|fig|inc|ltd|jr|sr|dept|est|vol|p|pp|[a-z]|\d+)\.$/i;

// The part of an unfinished answer whose sentences can no longer change, or '' when nothing is certain yet.
function settled(raw){
  const text=String(raw||'');
  // Code, tables, links and lists read differently once they are complete: wait for those.
  if(/```|\||\]\(|<think/i.test(text))return '';
  let end=0;for(const m of text.matchAll(/[.!?]+["')*_]*(?=\s+\S)/g)){const upto=text.slice(0,m.index+m[0].length);if(!ABBREVIATION.test(upto.replace(/["')*_]+$/,'')))end=upto.length;}
  const ready=text.slice(0,end);
  // An emphasis that is still open would leave its star in the spoken text.
  return (ready.match(/\*\*/g)||[]).length%2||/^\s*(?:[-*•#]|\d+[.)])/m.test(ready)?'':ready;
}
class EarlySpeech{
  // begin(text) starts a reply and resolves true once it is heard; more(text) continues it; end() says it is complete;
  // restart(text) stops and reads the text from the start.
  constructor({begin,more,end,restart}){Object.assign(this,{begin,more,end,restart});this.said='';this.stopped=false;this.queue=Promise.resolve(true);}
  feed(raw){
    if(this.stopped||this.said.length>=BRIEF_ENOUGH)return;
    let body='';for(const s of sentencesOf(speakableText(settled(raw)))){body+=(body?' ':'')+s;if(body.length>=BRIEF_ENOUGH)break;}
    if(body.length<=this.said.length||!body.startsWith(this.said)||body.length>300)return;
    this.speak(body.slice(this.said.length).trim());this.said=body;
  }
  speak(text){
    const first=!this.said;
    this.queue=this.queue.then(ok=>this.stopped?false:first?this.begin(text):ok&&this.more(text)).catch(()=>false);
  }
  // Resolves true when this has taken care of reading the finished answer.
  async finish(message){
    if(this.stopped)return true;if(!this.said)return false;
    const full=briefSpeech(message).text;
    const ok=await this.queue;if(this.stopped)return true;
    if(!ok)return false;
    if(!full.startsWith(this.said)){this.stopped=true;await this.restart(full);return true;}
    const rest=full.slice(this.said.length).trim();if(rest)await this.more(rest);
    if(!this.stopped)this.end();this.stopped=true;return true;
  }
  cancel(){this.stopped=true;}
  // The answer failed: what was already said may finish, and nothing follows it.
  abandon(){if(this.stopped)return;this.stopped=true;this.queue.then(()=>this.end());}
}
module.exports={EarlySpeech,settled};
