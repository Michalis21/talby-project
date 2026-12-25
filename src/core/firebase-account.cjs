'use strict';
const http=require('node:http');
const {randomBytes}=require('node:crypto');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {Gateway}=require('./gateway.cjs');
const {latinDisplayName}=require('./display-name.cjs');
const {BillingPreview}=require('./billing-preview.cjs');

class FirebaseAccount extends Gateway {
  constructor(options){
    super({...options,origin:'https://'+options.firebase.authDomain});
    this.firebase=options.firebase;
    this.billingPreview=new BillingPreview({origin:options.previewBillingOrigin,key:options.previewBillingKey,fetcher:this.fetcher});
  }

  snapshot(){
    const view=super.snapshot();
    if(this.billingPreview.enabled)view.catalog={...view.catalog,test:true};
    return view;
  }

  async firebaseRequest(url,body){
    const response=await this.fetcher(url+'?key='+encodeURIComponent(this.firebase.apiKey),{
      method:'POST',body:body instanceof URLSearchParams?body:JSON.stringify(body),
      headers:body instanceof URLSearchParams?{}:{'Content-Type':'application/json'},
      redirect:'error',signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){
      throw Object.assign(new Error(response.status>=500?'Firebase is temporarily unavailable.':'Google sign-in could not be verified. Please sign in again.'),{
        status:response.status===400||response.status===401?401:response.status
      });
    }
    return response.json();
  }

  async tokens(refresh){
    const data=await this.firebaseRequest('https://securetoken.googleapis.com/v1/token',new URLSearchParams({grant_type:'refresh_token',refresh_token:refresh}));
    if(!data.id_token||!data.refresh_token||!(Number(data.expires_in)>0))throw new Error('Incomplete Firebase session.');
    return {access:data.id_token,refresh:data.refresh_token,expiresAt:Date.now()+Number(data.expires_in)*1000};
  }

  async identity(access){
    const data=await this.firebaseRequest('https://identitytoolkit.googleapis.com/v1/accounts:lookup',{idToken:access});
    const user=data.users?.[0];
    if(!user?.emailVerified||!user.providerUserInfo?.some(p=>p.providerId==='google.com')||
      !/^[a-zA-Z0-9_-]{16,128}$/.test(user.localId)||typeof user.email!=='string')throw new Error('A verified Google account is required.');
    const google=user.providerUserInfo.find(provider=>provider.providerId==='google.com');
    const displayName=[google.displayName,user.displayName].find(value=>typeof value==='string'&&value.trim())?.trim().slice(0,120)||null;
    return {id:user.localId,email:user.email,displayName:latinDisplayName(displayName),photo:google.photoUrl||null,usage:{plan:'free',name:'Talby Free'},plans:{free:{cloudAvailable:false}},catalog:{available:false}};
  }

  async raw(route,body,signal,access){
    if(route==='/auth/refresh')return this.tokens(body.refresh);
    if(route==='/v1/account')return this.accountWithBilling(access);
    if(route==='/v1/logout')return {}; // Firebase client sign-out clears this device's encrypted session.
    if(route==='/v1/account/export'){const account=await this.identity(access);return {format:'talby-account-export',version:1,generatedAt:new Date().toISOString(),account:{id:account.id,email:account.email,displayName:account.displayName,provider:'google'},note:'This build keeps only your Google sign-in identity in Firebase. Conversations, memory and files stay on this computer.'};}
    if(route==='/v1/account/delete'){await this.firebaseRequest('https://identitytoolkit.googleapis.com/v1/accounts:delete',{idToken:access});return {deleted:true};}
    throw new Error('Cloud services are unavailable for this build.');
  }

  async accountWithBilling(access){
    const account=await this.identity(access);
    if(!this.billingPreview.enabled)return account;
    // Billing can enrich the verified profile without replacing its identity or session.
    account.plans.premium={cloudAvailable:false};
    try{
      Object.assign(account,await this.billingPreview.account(access));
    }catch{
      account.catalog={available:false,test:true,temporarilyUnavailable:true};
    }
    return account;
  }

  async openBillingPreview(endpoint,options={}){
    if(this.signing||this.signingOut||!this.session||!this.account?.catalog?.test||!this.account.catalog.available){
      throw new Error('Sign in and refresh your account to open Stripe test billing.');
    }
    const generation=this.accountGeneration;
    if(this.session.expiresAt<Date.now()+30000)await this.refresh();
    if(!this.session||this.signingOut||generation!==this.accountGeneration)throw new Error('Your account changed. Try again.');
    const page=await this.billingPreview.hostedPage(endpoint,this.session.access,options);
    if(this.signing||this.signingOut||generation!==this.accountGeneration)throw new Error('Your account changed. Try again.');
    await this.open(page);
    return {opened:true};
  }

  async checkout(interval='month'){return this.billingPreview.enabled?this.openBillingPreview('checkout',{interval}):super.checkout(interval);}
  async portal(){return this.billingPreview.enabled?this.openBillingPreview('portal'):super.portal();}

  async signIn(){
    if(this.signing||this.signingOut)throw new Error('An account change is already in progress.');
    // Load assets before starting the callback server. A damaged installation
    // must fail here, instead of leaving the browser waiting for a response.
    let page, wordmark;
    try {
      page=readFileSync(path.join(__dirname,'firebase-signin.html'),'utf8');
      wordmark=readFileSync(path.join(__dirname,'../ui/assets/brand/talby-wordmark-black.png'));
    } catch {
      throw new Error('Talby could not load its sign-in page. Repair or reinstall Talby, then try again.');
    }
    this.signing=true;this.emit('update');
    const ticket=randomBytes(32).toString('hex');
    const route='/'+ticket;
    let origin,finish,fail,timeout,processing=false;
    const result=new Promise((resolve,reject)=>{finish=resolve;fail=reject;});
    result.catch(()=>{});
    const server=http.createServer(async(req,res)=>{
      const reply=(status,text)=>{res.writeHead(status);res.end(text);};
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('X-Content-Type-Options','nosniff');
      if(req.headers.host!==new URL(origin).host)return reply(400,'Invalid host.');
      if(req.method==='GET'&&req.url===route+'/wordmark'){
        res.setHeader('Content-Type','image/png');
        return reply(200,wordmark);
      }
      if(req.method==='GET'&&req.url===route){
        res.setHeader('Content-Type','text/html; charset=utf-8');
        res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'nonce-${ticket}' https://www.gstatic.com https://apis.google.com; frame-src https://${this.firebase.authDomain}; connect-src 'self' https://*.googleapis.com; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'`);
        return reply(200,page.replaceAll('%%NONCE%%',ticket).replace('%%CONFIG%%',JSON.stringify(this.firebase)));
      }
      if(req.method!=='POST'||req.url!==route||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return reply(403,'Invalid sign-in return.');
      if(processing)return reply(409,'Sign-in is already being verified.');
      processing=true;
      try{
        let size=0;const chunks=[];
        for await(const chunk of req){size+=chunk.length;if(size>16384)throw new Error('Invalid sign-in response.');chunks.push(chunk);}
        const {refresh}=JSON.parse(Buffer.concat(chunks).toString());
        if(typeof refresh!=='string'||!refresh||refresh.length>12000)throw new Error('Invalid sign-in response.');
        const session=await this.tokens(refresh);
        const account=await this.accountWithBilling(session.access);
        if(!this.signing||res.destroyed)throw new Error('Sign-in expired.');
        await this.save(session);
        this.session=session;this.account=account;this.accountGeneration++;
        res.once('finish',finish);reply(200,'Signed in.');
      }catch(error){reply(400,'Sign-in failed. Return to Talby and try again.');fail(error);}
    });
    try{
      await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
      origin='http://localhost:'+server.address().port;
      timeout=setTimeout(()=>fail(new Error('Google sign-in timed out. Please try again.')),300000);
      await this.open(origin+route);await result;
    }finally{clearTimeout(timeout);server.close();server.closeAllConnections();this.signing=false;this.emit('update');}
    return this.snapshot();
  }
}
module.exports={FirebaseAccount};
