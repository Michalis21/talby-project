'use strict';
// Smart Interruption (engine B07). A bare "hold on" / "wait" / "enough" said while Talby is talking means "stop the voice",
// not a question for the AI. It silences speech only: running work and approvals are untouched ("cancel" does that),
// and said while Talby is silent it is read like any other request.
const fold=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?,…]+/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:hey |ok |okay )?(?:talby|tolby) /,'');
const BARGE=/^(?:hold on|hold up|wait|wait a (?:sec|second|moment|minute)|one (?:sec|second|moment)|just a (?:sec|second|moment)|hang on|hang on a (?:sec|second)|enough|enough already|ok ok|okay okay|alright alright|got it|i get it|i got it|that'?s? (?:enough|ok|okay|fine)|περιμενε|μισο λεπτο|αρκετα|ενταξει ενταξει)$/;
const isBargeIn=text=>typeof text==='string'&&text.length<60&&BARGE.test(fold(text));
module.exports={isBargeIn};
