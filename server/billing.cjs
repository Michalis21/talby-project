'use strict';
const {fail}=require('./policy.cjs');
const {LAUNCH_OFFERS,yearlySaving}=require('./plan-policy.cjs');
const INTERVALS=['month','year'];
class Billing {
  constructor({store,stripe,priceId,yearlyPriceId=null,portalId,origin,live=false,preview=false}){Object.assign(this,{store,stripe,priceId,yearlyPriceId,portalId,origin,live,preview});this.locks=new Map();}
  configured(){return !!(this.stripe&&this.priceId);}
  priceFor(interval='month'){if(!INTERVALS.includes(interval))fail(400,'interval','Choose monthly or yearly.');const id=interval==='year'?this.yearlyPriceId:this.priceId;if(!id)fail(503,'billing',interval==='year'?'Yearly Premium is not available yet. Monthly still works.':'Premium is not available yet.');return id;}
  priceIds(){return [this.priceId,this.yearlyPriceId].filter(Boolean);}
  async catalog({fresh=false}={}){
    if(fresh)return this.readCatalog();
    if(this.cachedPrice && this.cachedPrice.expires>Date.now())return this.cachedPrice.value;
    if(!this.pendingPrice){
      this.pendingPrice=this.readCatalog().then(value=>{
        if(value.available)this.cachedPrice={value:Object.freeze(value),expires:Date.now()+30000};
        return value;
      }).finally(()=>{this.pendingPrice=null;});
    }
    return this.pendingPrice;
  }
  // One Stripe price per interval; currency_options carries USD beside EUR.
  // Live mode refuses any amount or tax rule that is not the decided launch offer.
  offerFrom(price,interval){
    if(!price.active||price.type!=='recurring'||price.recurring?.interval!==interval||price.recurring?.interval_count!==1||price.recurring?.usage_type==='metered'||price.billing_scheme!=='per_unit'||price.transform_quantity||!Number.isSafeInteger(price.unit_amount)||price.unit_amount<=0||price.livemode!==this.live)fail(503,'billing','Premium is not available yet.');
    const amounts={[price.currency]:{amount:price.unit_amount,tax:price.tax_behavior}};
    for(const [currency,option] of Object.entries(price.currency_options||{}))if(Number.isSafeInteger(option?.unit_amount)&&option.unit_amount>0)amounts[currency]={amount:option.unit_amount,tax:option.tax_behavior||price.tax_behavior};
    if(this.live){const want=LAUNCH_OFFERS[interval].currencies;if(price.currency!=='eur'||Object.entries(want).some(([c,w])=>amounts[c]?.amount!==w.amount||amounts[c]?.tax!==w.taxBehavior))fail(503,'billing','Premium pricing is being verified.');}
    const prices={};for(const [c,a] of Object.entries(amounts))prices[c]={amount:a.amount,tax:a.tax==='inclusive'?'Tax included.':'Taxes calculated at checkout.'};
    return {interval,amount:price.unit_amount,currency:price.currency,tax:prices[price.currency].tax,prices};
  }
  async readCatalog(){
    if(!this.configured())return {available:false};
    const month=this.offerFrom(await this.stripe.prices.retrieve(this.priceId,{expand:['currency_options']}),'month');
    const year=this.yearlyPriceId?this.offerFrom(await this.stripe.prices.retrieve(this.yearlyPriceId,{expand:['currency_options']}),'year'):null;
    const saving=year&&month.currency===year.currency?Math.round(100*(1-year.amount/(12*month.amount))):0;
    return {available:true,amount:month.amount,currency:month.currency,interval:'month',tax:month.tax,test:!this.live,offers:year?{month,year}:{month},yearlySavingPercent:saving||(year?yearlySaving(year.currency):0)};
  }
  async checkout(user,{interval='month'}={}){
    await this.catalog({fresh:true});if(!this.configured())fail(503,'billing','Premium is not available yet.');
    const priceId=this.priceFor(interval);
    return this.exclusive(user.id,async()=>{
      user=this.store.user(user.id);if(user.plan==='premium'&&user.paid_until>this.store.now())fail(409,'subscribed','You already have Premium. Manage your plan instead.');
      let customer=user.customer;
      if(!customer){const item=await this.stripe.customers.create({email:user.email,metadata:{talby_user:user.id}},{idempotencyKey:`customer:${user.id}`});customer=item.id;this.store.db.prepare('UPDATE users SET customer=? WHERE id=?').run(customer,user.id);}
      const active=await this.stripe.subscriptions.list({customer,status:'all',limit:100});
      if(active.has_more||active.data.some(s=>!['canceled','incomplete_expired'].includes(s.status)))fail(409,'existing_subscription','A subscription already exists. Manage your plan to continue.');
      const open=await this.stripe.checkout.sessions.list({customer,status:'open',limit:100});
      const sessions=open.data.filter(session=>session.mode==='subscription');
      if(open.has_more||sessions.length>1)fail(409,'checkout_pending','A subscription checkout is already open. Finish it or wait for it to expire before trying again.');
      if(sessions.length===1){
        const [session]=sessions;
        if(session.livemode!==this.live||session.client_reference_id!==user.id||session.metadata?.talby_price!==priceId||!session.url)fail(409,'checkout_pending','A subscription checkout is already open for a different offer.');
        return {url:session.url};
      }
      const slot=Math.floor(this.store.now()/1800000);
      const session=await this.stripe.checkout.sessions.create({
        mode:'subscription',customer,line_items:[{price:priceId,quantity:1}],
        ...(this.preview && !this.live ? {managed_payments:{enabled:false},automatic_tax:{enabled:false}} : {automatic_tax:{enabled:true}}),
        customer_update:{address:'auto'},billing_address_collection:'required',
        subscription_data:{billing_mode:{type:'flexible'},metadata:{talby_user:user.id}},
        metadata:{talby_price:priceId,talby_interval:interval},client_reference_id:user.id,
        success_url:`${this.origin}/billing/return`,cancel_url:`${this.origin}/billing/return`,
        // The expiry and key describe the same slot. Retries send identical
        // parameters, with headroom above Stripe's 30-minute minimum.
        expires_at:(slot+3)*1800
      },{idempotencyKey:`checkout:${user.id}:${slot}:${priceId}`});
      if(session.status!=='open'||!session.url)fail(409,'checkout_pending','This checkout is no longer open. Refresh your account to check the payment status.');
      return {url:session.url};
    });
  }
  exclusive(key,fn){const prior=this.locks.get(key)||Promise.resolve();const next=prior.catch(()=>{}).then(fn);this.locks.set(key,next);return next.finally(()=>{if(this.locks.get(key)===next)this.locks.delete(key);});}
  async portal(user){
    if(!this.configured()||!user.customer||!this.portalId)fail(409,'billing','There is no subscription portal available.');
    const session=await this.stripe.billingPortal.sessions.create({
      customer:user.customer,configuration:this.portalId,return_url:`${this.origin}/billing/return`
    });
    return {url:session.url};
  }
  async *subscriptionHistory(customer){
    const seen=new Set();
    let cursor;
    for(;;){
      const page=await this.stripe.subscriptions.list({customer,status:'all',limit:100,expand:['data.latest_invoice'],...(cursor?{starting_after:cursor}:{})});
      yield* page.data;
      if(!page.has_more)return;
      cursor=page.data.at(-1)?.id;
      if(!cursor||seen.has(cursor))throw new Error('Stripe did not advance the subscription history.');
      seen.add(cursor);
    }
  }
  async reconcile(customer){
    return this.exclusive(customer,async()=>{
      const user=this.store.db.prepare('SELECT * FROM users WHERE customer=?').get(customer);if(!user)return;
      let paid=null;
      for await(const sub of this.subscriptionHistory(customer)){const item=sub.items?.data?.find(i=>this.priceIds().includes(i.price?.id));const invoice=sub.latest_invoice;
        if(sub.livemode!==this.live||sub.metadata?.talby_user!==user.id||!item||sub.status!=='active'||sub.pause_collection||!invoice||typeof invoice==='string'||invoice.status!=='paid'||invoice.amount_paid<=0)continue;
        const until=(item.current_period_end||sub.current_period_end)*1000,from=(item.current_period_start||sub.current_period_start)*1000;
        if(Number.isFinite(until)&&until>this.store.now()&&Number.isFinite(from)&&(!paid||until>paid.until))paid={id:sub.id,from,until};
      }
      this.store.db.prepare("UPDATE users SET plan=CASE WHEN billing_hold=1 THEN 'free' ELSE ? END,paid_from=?,paid_until=?,subscription=? WHERE id=?").run(paid?'premium':'free',paid?.from||0,paid?.until||0,paid?.id||null,user.id);
    });
  }
  async event(event){
    if(event.livemode!==this.live)fail(400,'mode','Incorrect payment mode.');
    if(this.store.db.prepare('SELECT 1 FROM events WHERE id=?').get(event.id))return;
    const object=event.data.object;let customer=typeof object.customer==='string'?object.customer:object.customer?.id;
    if(['charge.refunded','charge.dispute.created','charge.dispute.closed'].includes(event.type)){
      if(!customer&&object.charge){const charge=await this.stripe.charges.retrieve(typeof object.charge==='string'?object.charge:object.charge.id);customer=typeof charge.customer==='string'?charge.customer:charge.customer?.id;}
      // Refunds/disputes require merchant review; an old invoice cannot silently restore paid access.
      if(customer)this.store.db.prepare("UPDATE users SET billing_hold=1,plan='free',paid_until=0 WHERE customer=?").run(customer);
    }
    if(this.preview && (!customer || !this.store.db.prepare('SELECT 1 FROM users WHERE customer=?').get(customer)))return;
    if(customer&&/^(customer\.subscription\.|invoice\.|checkout\.session\.|charge\.)/.test(event.type))await this.reconcile(customer);
    this.store.db.prepare('INSERT OR IGNORE INTO events VALUES(?,?,?)').run(event.id,event.type,this.store.now());
  }
}
module.exports={Billing};
