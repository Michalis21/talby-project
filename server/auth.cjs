'use strict';
const crypto=require('node:crypto');
const {fail,loopback,pkce,verifyChallenge,token}=require('./policy.cjs');
class Auth {
  constructor({store,origin,clientId,clientSecret,verifyIdentity,fetcher=fetch}){Object.assign(this,{store,origin,clientId,clientSecret,verifyIdentity,fetcher});}
  configured(){return !!(this.clientId&&this.clientSecret);}
  start({redirect,challenge,state:desktopState}){
    if(!this.configured())fail(503,'signin','Talby accounts are not available on this server yet.');
    redirect=loopback(redirect);pkce(challenge);pkce(desktopState);const nonce=token();
    const verifier=token()+token().slice(0,10),oauthChallenge=crypto.createHash('sha256').update(verifier).digest('base64url');
    const state=this.store.putFlow('google',{redirect,challenge,nonce,verifier,desktopState});
    const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search=new URLSearchParams({client_id:this.clientId,redirect_uri:`${this.origin}/auth/callback`,response_type:'code',scope:'openid email',state,nonce,code_challenge:oauthChallenge,code_challenge_method:'S256',prompt:'select_account'});
    return {url:url.href};
  }
  async callback(query){
    if(typeof query.state!=='string'||query.state.length>200)fail(400,'signin','Invalid sign-in state.');
    const flow=this.store.takeFlow(query.state,'google');
    if(query.error==='access_denied'){
      const redirect=new URL(flow.redirect);
      redirect.searchParams.set('state',flow.desktopState);
      redirect.searchParams.set('error','access_denied');
      return redirect.href;
    }
    if(query.error||typeof query.code!=='string'||query.code.length>4000)fail(400,'signin','Sign-in was cancelled. Return to Talby and try again.');
    const response=await this.fetcher('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:query.code,client_id:this.clientId,client_secret:this.clientSecret,redirect_uri:`${this.origin}/auth/callback`,grant_type:'authorization_code',code_verifier:flow.verifier}),signal:AbortSignal.timeout(15000)});
    if(!response.ok)fail(401,'signin','Sign-in could not be verified. Try again.');
    const data=await response.json(),claims=await this.verifyIdentity(data.id_token);
    if(claims.nonce!==flow.nonce||claims.email_verified!==true||typeof claims.sub!=='string'||!claims.sub||typeof claims.email!=='string')fail(401,'signin','Your account could not be verified.');
    const user=this.store.identity(`google:${claims.sub}`,claims.email);
    const code=this.store.putFlow('desktop',{user:user.id,challenge:flow.challenge},60000);
    const url=new URL(flow.redirect);url.searchParams.set('code',code);url.searchParams.set('state',flow.desktopState);return url.href;
  }
  exchange({code,verifier}){
    if(typeof code!=='string'||code.length>200)fail(400,'signin','Invalid sign-in code.');
    const flow=this.store.takeFlow(code,'desktop');if(!verifyChallenge(verifier,flow.challenge))fail(401,'signin','Sign-in verification failed.');return this.store.issue(flow.user);
  }
}
module.exports={Auth};
