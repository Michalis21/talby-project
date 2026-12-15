'use strict';
// Exact-answer cache for timeless, non-personal questions ("What is the capital of Greece?").
// One cache is shared by everyone, so it is deliberately narrow: only a first message with no
// conversation history, short, with nothing about the person (my/me/I), nothing that changes
// (today, now, latest, prices, scores, weather, news, dates, numbers that look like time or money),
// and nothing private. Answers expire after an hour. A hit costs nothing and never reaches a provider.
// Personal or time-sensitive text is never stored, so one person's data cannot reach another.
const crypto=require('node:crypto');
const MAX_CHARS=200,TTL_MS=3600000,MAX_ENTRIES=500,MIN_ANSWER=20,MAX_ANSWER=3000;
const PERSONAL=/\b(?:i|i'm|i’m|i've|i’ve|i'll|i’ll|i'd|i’d|me|my|mine|myself|we|our|us|you|your)\b/i;
const CHANGING=/\b(?:today|tonight|tomorrow|yesterday|now|current(?:ly)?|latest|recent(?:ly)?|new(?:est)?|news|price|prices|cost|weather|forecast|score|scores|stock|stocks|rate|rates|trending|live|breaking|this (?:week|month|year)|right now|time|date|day|year|202\d|20[3-9]\d)\b/i;
const PRIVATE=/\b(?:password|passcode|pin|iban|ssn|passport|credit card|card number|address|phone number|email|diagnos|medical|salary|lawyer|divorce)\b|[@\d]{6,}/i;
const SIMPLE=/^[\p{L}\p{N} ,.'’?!:;()\-]+$/u;
const normalize=text=>String(text).normalize('NFC').toLowerCase().replace(/\s+/g,' ').replace(/[?.!]+$/,'').trim();
function cacheable(text,{history=0}={}){
  if(typeof text!=='string'||history>0)return false;
  const t=text.trim();
  return t.length>=4&&t.length<=MAX_CHARS&&SIMPLE.test(t)&&!PERSONAL.test(t)&&!CHANGING.test(t)&&!PRIVATE.test(t)&&!/https?:|www\./i.test(t);
}
class AnswerCache {
  constructor({now=Date.now,ttlMs=TTL_MS,max=MAX_ENTRIES}={}){this.now=now;this.ttl=ttlMs;this.max=max;this.map=new Map();this.hits=0;this.misses=0;}
  key(text,language=''){return crypto.createHash('sha256').update(language+'\u0000'+normalize(text)).digest('hex');}
  get(text,opts){
    if(!cacheable(text,opts)){return null;}
    const k=this.key(text,opts?.language),e=this.map.get(k);
    if(!e||e.until<=this.now()){if(e)this.map.delete(k);this.misses++;return null;}
    this.map.delete(k);this.map.set(k,e);this.hits++;return e;
  }
  set(text,answer,opts){
    if(!cacheable(text,opts)||typeof answer!=='string'||answer.length<MIN_ANSWER||answer.length>MAX_ANSWER)return false;
    this.map.set(this.key(text,opts?.language),{answer,until:this.now()+this.ttl,provider:opts?.provider,model:opts?.model});
    while(this.map.size>this.max)this.map.delete(this.map.keys().next().value);
    return true;
  }
  stats(){return {entries:this.map.size,hits:this.hits,misses:this.misses,hitRate:this.hits+this.misses?this.hits/(this.hits+this.misses):0};}
}
module.exports={AnswerCache,cacheable,normalize};
