'use strict';
// Shuffle and repeat for whatever is playing (CAT-A380): “Shuffle”, “Put this song on repeat”, “Stop repeating”. Windows passes
// it to any player that offers it (Spotify, Apple Music, Media Player…); the new state is read back, and “Undo that” restores it.
const MODES=Object.freeze({shuffle:['on','off'],repeat:['one','all','off']});
const fold=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’‘]/g,"'").toLowerCase().trim().replace(/[.!?;]+$/,'').replace(/ please$/,'');
const ONE='(?:song|track|tune|episode|video|one)',MANY='(?:(?:the |my |this |that )?(?:playlist|album|queue|list|whole (?:playlist|album|thing)|music|songs)|all(?: (?:the )?songs)?|everything)';
const RULES=[
  ['shuffle','off',new RegExp(`^(?:(?:turn|switch) (?:off )?(?:the )?shuffle(?: mode)?(?: off)?|shuffle(?: mode)? off|(?:stop|no more) shuffl(?:e|ing)(?: ${MANY})?|unshuffle|(?:disable|end) shuffle|(?:play|put) (?:it|this|them|${MANY}) (?:back )?in order)$`),/\boff\b|stop|no more|unshuffle|disable|end shuffle|in order/],
  ['shuffle','on',new RegExp(`^(?:(?:turn|switch) (?:on )?(?:the )?shuffle(?: mode)?(?: on)?|(?:enable )?shuffle(?: mode)?(?: on| (?:it|this|them|${MANY}))?|(?:play|put) (?:it|this|them|${MANY}) (?:on shuffle|shuffled|in (?:a )?random order)|mix (?:up )?(?:the songs|my music|the playlist)(?: up)?)$`)],
  ['repeat','off',new RegExp(`^(?:(?:turn|switch) (?:off )?(?:the )?(?:repeat|loop)(?: mode)?(?: off)?|(?:repeat|loop)(?: mode)? off|(?:stop|no more|quit) (?:repeating|looping)(?: (?:it|(?:this|that|the) ${ONE}|${MANY}))?|disable (?:repeat|loop)|take (?:it|this|(?:this|that|the) ${ONE}) off (?:repeat|loop))$`),/\boff\b|stop|no more|quit|disable/],
  ['repeat','one',new RegExp(`^(?:(?:repeat|loop) (?:this|that|the|the current) ${ONE}|loop (?:it|this|that)|(?:play|put|keep) (?:it|this|that|(?:this|that|the) ${ONE}) (?:playing )?on (?:repeat|(?:a )?loop)|repeat one|play (?:this|that|the) ${ONE} over and over(?: again)?)$`)],
  ['repeat','all',new RegExp(`^(?:(?:turn|switch) (?:on )?(?:the )?(?:repeat|loop)(?: mode)?(?: on)?|repeat(?: mode)? on|(?:repeat|loop) ${MANY}|(?:play|put|keep) ${MANY} (?:playing )?on (?:repeat|(?:a )?loop))$`)]
];
function parseMode(text){
  if(typeof text!=='string'||text.length>80)return null;
  let s=fold(text),app;if(!/shuffl|repeat|loop|order|over and over|^mix /.test(s))return null;
  const on=/ (?:on|in) (spotify|vlc|apple music|amazon music|deezer|tidal|media player)$/.exec(s);
  if(on){app=on[1].replace(' ','-');s=s.slice(0,on.index);}
  // "Turn shuffle" says nothing without on or off.
  if(/^(?:turn|switch) (?!.*\b(?:on|off)\b)/.test(s))return null;
  for(const [key,mode,rx,must] of RULES)if(rx.test(s)&&(!must||must.test(s)))return {type:'media',key,mode,...(app?{app}:{})};
  return null;
}
function validateMode(value){
  if(!MODES[value.key]?.includes(value.mode))throw new Error('Say shuffle on or off, or repeat this song, all or off.');
  return {type:'media',key:value.key,mode:value.mode,...(value.app?{app:value.app}:{})};
}
/** What to say once Windows has read the player's state back. */
function modeMessage(a,{from,to},app,what){
  const same=from===to;
  if(a.key==='shuffle')return same?`Shuffle is already ${to} in ${app}.`:`Shuffle is ${to} in ${app}.`;
  if(to==='one')return `${what} ${same?'is already on':'is on'} repeat.`;
  return to==='all'?`${app} ${same?'already repeats':'repeats'} the whole list.`:`Repeat is ${same?'already ':''}off in ${app}.`;
}
module.exports={parseMode,validateMode,modeMessage,MODES};
