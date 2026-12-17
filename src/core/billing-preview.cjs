'use strict';
const {createHmac, randomBytes, timingSafeEqual}=require('node:crypto');

const previewOrigin='http://127.0.0.1:8787';
const route='/v1/preview/billing/';
const hexPattern=/^[a-f0-9]{64}$/;

class BillingPreview {
  constructor({origin,key,fetcher=fetch}){
    this.enabled=origin===previewOrigin&&typeof key==='string'&&hexPattern.test(key);
    this.key=this.enabled?key:null;
    this.fetcher=fetcher;
  }

  async request(endpoint,options,timeout){
    let response;
    try{
      response=await this.fetcher(previewOrigin+route+endpoint,{
        ...options,redirect:'error',signal:AbortSignal.timeout(timeout)
      });
    }catch{
      throw new Error('The local Stripe test service is unavailable. Restart the billing preview and try again.');
    }
    if(!response.ok){
      if(response.status===401)throw new Error('Google sign-in could not be confirmed for this billing preview. Refresh your account and try again.');
      if(response.status===409)throw new Error('A subscription or Checkout session may already exist. Refresh your account to continue.');
      throw new Error('The local Stripe test service could not complete your request. Try again.');
    }
    try{return await response.json();}
    catch{throw new Error('The local Stripe test service returned an unreadable response.');}
  }

  async call(endpoint,access,body={}){
    if(!this.enabled||!access)throw new Error('Open the local billing preview and sign in with Google first.');
    const challenge=randomBytes(32).toString('hex');
    const proof=await this.request('proof?challenge='+challenge,{method:'GET'},1000);
    const expected=createHmac('sha256',Buffer.from(this.key,'hex'))
      .update('talby-billing-preview-v1:'+challenge,'ascii').digest();
    if(typeof proof?.proof!=='string'||!hexPattern.test(proof.proof)||
      !timingSafeEqual(expected,Buffer.from(proof.proof,'hex'))){
      throw new Error('Talby could not verify the local Stripe test service. Restart the billing preview and try again.');
    }
    const headers={Authorization:'Bearer '+access,'X-Talby-Preview-Key':this.key};
    if(endpoint==='account')return this.request(endpoint,{method:'GET',headers},5000);
    return this.request(endpoint,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)},20000);
  }

  async account(access){
    const {catalog,usage}=await this.call('account',access);
    if(catalog?.test!==true||catalog.available!==true||!Number.isSafeInteger(catalog.amount)||
      catalog.amount<=0||!(/^[a-z]{3}$/.test(catalog.currency||''))||catalog.interval!=='month'){
      throw new Error('Talby could not verify a monthly Stripe test price.');
    }
    const paid=usage?.plan==='premium';
    return {
      catalog:{available:true,test:true,amount:catalog.amount,currency:catalog.currency,interval:'month',
        tax:catalog.tax==='Tax included.'?'Tax included.':'Taxes shown at checkout.',
        ...(catalog.offers?.year&&Number.isSafeInteger(catalog.offers.year.amount)?{yearly:{amount:catalog.offers.year.amount,currency:catalog.offers.year.currency},yearlySavingPercent:Number(catalog.yearlySavingPercent)||0}:{})},
      usage:{plan:paid?'premium':'free',name:paid?'Talby Premium test':'Talby Free'}
    };
  }

  async hostedPage(endpoint,access,{interval='month'}={}){
    if(endpoint!=='checkout'&&endpoint!=='portal')throw new Error('Choose a Stripe test action.');
    const {url}=await this.call(endpoint,access,endpoint==='checkout'?{interval:interval==='year'?'year':'month'}:{});
    let page;
    try{page=new URL(url);}catch{}
    const expectedHost=endpoint==='checkout'?'checkout.stripe.com':'billing.stripe.com';
    const expectedPath=endpoint==='checkout'?/^\/c\/pay\/cs_test_[a-zA-Z0-9]+$/:/^\/p\/session\/test_[a-zA-Z0-9]+$/;
    if(page?.protocol!=='https:'||page.hostname!==expectedHost||page.port||page.username||page.password||
      !expectedPath.test(page.pathname)){
      throw new Error('Talby received an invalid Stripe test page.');
    }
    return page.href;
  }
}

module.exports={BillingPreview};
