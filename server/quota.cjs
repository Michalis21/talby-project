'use strict';
// Provider quota manager. Free and paid API tiers publish hard limits (requests and tokens per
// minute and per day). Hitting one costs a failed attempt and, with some providers, a cool-down,
// so the router asks here first and skips a route that has no room left. Limits come from the
// route's `limits` ({rpm,rpd,tpm,tpd}), copied from the verified model registry. A missing number
// means "not published", never "unlimited": it is simply not enforced here and a provider 429 still
// trips the health breaker. Windows are rolling (the last 60 s and the last 24 h), which is slightly
// stricter than providers that reset at a fixed hour, so Talby never runs ahead of a reset it cannot see.
const MINUTE=60000,DAY=86400000;
const KEYS=['rpm','rpd','tpm','tpd'];
function validateLimits(limits){
  if(limits==null)return null;
  if(typeof limits!=='object'||Array.isArray(limits)||Object.keys(limits).some(k=>!KEYS.includes(k)))throw new Error('Limits may only set rpm, rpd, tpm and tpd.');
  for(const k of KEYS)if(limits[k]!==undefined&&(!Number.isSafeInteger(limits[k])||limits[k]<1))throw new Error(`Invalid ${k} limit.`);
  return Object.freeze({...limits});
}
class QuotaManager {
  constructor({now=Date.now}={}){this.now=now;this.routes=new Map();this.blocked=new Map();}
  #entry(id){let e=this.routes.get(id);if(!e){e={events:[]};this.routes.set(id,e);}return e;}
  #trim(e,t){const cut=t-DAY;while(e.events.length&&e.events[0].at<=cut)e.events.shift();}
  #sums(e,t){let rpm=0,tpm=0,rpd=0,tpd=0;for(const x of e.events){rpd++;tpd+=x.tokens;if(x.at>t-MINUTE){rpm++;tpm+=x.tokens;}}return {rpm,rpd,tpm,tpd};}
  // Would one more request of about `tokens` tokens fit inside every published limit?
  allows(route,tokens=0){
    const t=this.now();if((this.blocked.get(route.id)||0)>t)return false;
    const limits=route.limits;if(!limits)return true;
    const e=this.#entry(route.id);this.#trim(e,t);const u=this.#sums(e,t);
    return (!limits.rpm||u.rpm+1<=limits.rpm)&&(!limits.rpd||u.rpd+1<=limits.rpd)&&(!limits.tpm||u.tpm+tokens<=limits.tpm)&&(!limits.tpd||u.tpd+tokens<=limits.tpd);
  }
  // Holds the room for one attempt; returns a handle that settle() replaces with the real token count.
  reserve(route,tokens=0){const e=this.#entry(route.id),event={at:this.now(),tokens:Math.max(0,tokens|0)};e.events.push(event);return event;}
  settle(handle,actualTokens){if(handle&&Number.isSafeInteger(actualTokens)&&actualTokens>=0)handle.tokens=actualTokens;}
  // The provider said "rate limited" or "quota used": stay away from that route until it is over.
  exhausted(route,retryAfterMs=60000){this.blocked.set(route.id,this.now()+Math.min(Math.max(retryAfterMs|0,1000),DAY));}
  // What the operator dashboard shows: used and remaining per published limit.
  snapshot(routes){
    const t=this.now();return routes.map(route=>{
      const e=this.#entry(route.id);this.#trim(e,t);const u=this.#sums(e,t),l=route.limits||{};
      return {route:route.id,blockedUntil:(this.blocked.get(route.id)||0)>t?this.blocked.get(route.id):null,
        ...Object.fromEntries(KEYS.map(k=>[k,{used:u[k],limit:l[k]??null,remaining:l[k]?Math.max(0,l[k]-u[k]):null}]))};
    });
  }
}
module.exports={QuotaManager,validateLimits,KEYS};
