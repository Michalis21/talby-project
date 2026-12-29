'use strict';
// "Click Send" / "Click Delete": a click that cannot be taken back is confirmed first, like Skydive's pause before send or delete.
// Only the name of the control matters; everything else clicks straight away. "Go ahead" then runs exactly that request.
const OBJ='(?: (?:now|all|it|this|that|selected|message|messages|email|emails|mail|money|payment|forever|permanently|file|files|item|items|order|account|post|thread|conversation|everything|history|data|your order|my order|the order|and close|and archive))*';
const VERBS='send|delete|remove|erase|discard|submit|pay|buy|purchase|publish|post|transfer|wipe|uninstall|format|deactivate|reply all|forward|αποστολη|στειλε|διαγραφη|διαγραψε|αφαιρεση|υποβολη|πληρωμη|αγορα|δημοσιευση|μεταφορα';
const FIXED='order now|confirm and (?:pay|order|send|delete)|confirm order and pay|proceed to (?:checkout|payment|pay)|subscribe and pay|accept and pay|agree and pay|book now|reserve now|donate(?: now)?|bid|place (?:a )?bid|tweet|install(?: now)?|reset|factory reset|sign out everywhere|log out everywhere|permanently delete|delete forever|leave (?:group|team|server)|checkout|check out|complete (?:purchase|order|payment)|place (?:your |my |the )?order|confirm (?:purchase|order|payment|delete|deletion|transfer)|close account|cancel (?:subscription|order|account|membership|plan)|unsubscribe|empty (?:trash|recycle bin|bin)|clear all|clear history|reset (?:everything|all|device)|sign out of all devices|log out of all devices';
// “Delete browsing data”, “Clear chat history”: what is deleted is named after the verb.
const GONE='(?:delete|remove|erase|wipe|clear) (?:[a-z0-9]+ ){0,3}(?:data|history|account|chats?|conversations?|files|everything|cookies|messages)';
const RISKY=new RegExp(`^(?:(?:${VERBS})${OBJ}|${FIXED}|${GONE})$`);
const fold=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[“”"'‘’.,:;!?…]+/g,' ').replace(/\s+/g,' ').trim();
const COMMITMENT=/^(?:complete|confirm|finali[sz]e|submit|cancel|delete|remove)\s+(?:(?:this|the|my|your|a|an|all|recurring|calendar)\s+){0,3}(?:reservations?|bookings?|appointments?|events?|meetings?)\b/;
function riskyName(name){const label=fold(name);return RISKY.test(label)||COMMITMENT.test(label);}
function confirmMessage(name){const n=String(name||'').trim().slice(0,40);return `“${n}” can’t be taken back once it’s pressed, so I haven’t clicked it. Say “Go ahead” and I’ll click it, or just carry on to leave it alone.`;}
module.exports={riskyName,confirmMessage};
