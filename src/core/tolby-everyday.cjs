'use strict';
// The words people really use (CAT-A406). Tolby's own phrases need its name or an exact wording; this turns everyday sentences into them,
// after everything else in Talby had its chance, so no other command changes. Whole sentences only, on this PC, nothing is guessed by an AI.
//  - clear: means the same thing whatever was said before.
//  - open: “What’s next?” can be about the answer you are reading, so in the middle of a conversation with the AI it stays there.
const TALK_MS=10*60000;
const tidy=text=>String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’‘'`]/g,'').replace(/[^a-z0-9: ]+/g,' ').replace(/\s+/g,' ').trim()
  .replace(/^(?:(?:hey|ok|okay|so|and|please|just|talby|tolby|can you|could you|will you|would you) )+/,'').replace(/(?: (?:please|thanks|thank you|talby|tolby))+$/,'');
const SPAN='(?: (today|tomorrow|this week))?',span=w=>w==='today'||w==='tomorrow'?w:'week';
const MEET='(?:meetings?|calls?|events?|appointments?)';
const PAUSE=/^(?:dont (?:bother|disturb|interrupt|nudge|bug) me|do not (?:disturb|bother|interrupt)(?: me)?|leave me (?:alone|be|in peace)|(?:stop|quit) (?:bugging|bothering|nudging|interrupting|disturbing) me|no (?:more )?(?:nudges|interruptions)|give me (?:some )?(?:peace|quiet|space)|(?:be |stay |keep )?quiet(?= (?:for|until|till))|hold (?:my|the|all) nudges|(?:im|i am) (?:busy|in a meeting|on a call|presenting)(?= (?:for|until|till) ))(?: (.+))?$/;
const REPORT='(?:daily |morning )?(?:summary|briefing|brief|rundown|overview|recap)(?: of my day)?';
const CLEAR=[
  // The day and the calendar.
  [/^(?:how (?:does|is) my day (?:look|looking|shaping up)|hows my day (?:look|looking|shaping up)|whats my day (?:like|looking like)|give me (?:a|the) (?:quick )?(?:rundown|run down|overview|summary) (?:of|for) (?:my day|today)|(?:walk|take|talk|run) me through my day|(?:walk|take|talk|run) me through today|run through my day|tell me about my day|how busy am i today|how busy is (?:today|my day)|whats on(?: for)? today|whats (?:the|my) plan(?: for)? today|what do i have (?:going )?on today|what have i got (?:going )?on today)(?: today| like)?$/,()=>'What does my day look like?'],
  [/^(?:hows my week (?:look|looking|shaping up)|how (?:does|is) my week (?:look|looking|shaping up)|what does my week look like|(?:hows|whats) my (?:schedule|calendar) (?:look|looking)(?: like)? this week|how busy (?:am i|is) (?:this|my) week|whats my week (?:like|looking like)|what (?:do i have|have i got) (?:going )?on this week|whats (?:on|the plan)(?: for)? this week)$/,()=>({type:'calendar',op:'list',span:'week'})],
  [/^(?:hows tomorrow (?:look|looking|shaping up)|how (?:does|is) tomorrow (?:look|looking)|what does (?:tomorrow|my day tomorrow) look like|what (?:do i have|have i got) (?:going )?on tomorrow|whats (?:on|happening|the plan)(?: for)? tomorrow|(?:hows|whats) my (?:schedule|calendar) (?:look|looking)(?: like)? tomorrow|is my (?:calendar|schedule|day) (?:full|busy|free|clear|empty) tomorrow|(?:when|what time) do i start tomorrow|whats (?:the )?first (?:thing )?(?:on my calendar )?tomorrow|how busy (?:am i|is) tomorrow|do i have anything(?: on)? tomorrow)$/,()=>({type:'calendar',op:'list',span:'tomorrow'})],
  [new RegExp(`^(?:what|which|how many|any) ${MEET} (?:(?:are|do i have) )?(?:left|still to come|remaining)(?: today)?$`),()=>({type:'calendar',op:'list',span:'today'})],
  [new RegExp(`^(?:whens|when is|what time is|whats) my (?:first|earliest|last) ${MEET}${SPAN}$`),m=>({type:'calendar',op:'list',span:m[1]?span(m[1]):'today'})],
  [new RegExp(`^(?:how long|how much time)(?: do i have| have i got| is there| is left| left)? (?:until|till|to|before) (?:(?:my |the )?next|my|the) ${MEET}$|^(?:whens|what time is|whats) (?:my|the) next ${MEET}$|^(?:when|what time) does my next ${MEET} (?:start|begin)$`),()=>({type:'calendar',op:'list',span:'next'})],
  [/^(?:do i have|have i got|is there) (?:any )?(?:time|a gap|room) (?:for (?:lunch|a coffee|coffee|a break|a walk|the gym|a nap|a quick call|a call|errands))(?: (today|tomorrow))?$|^do i have (?:any )?(?:gaps|free slots|breaks)(?: (today|tomorrow))?$/,m=>({type:'calendar',op:'free',span:m[1]||m[2]||'today'})],
  [new RegExp(`^(?:do|are|did) (?:any|some) of my ${MEET} (?:clash|clashing|overlap|overlapping|conflict|conflicting)${SPAN}$|^(?:are )?any ${MEET} (?:clashing|overlapping|conflicting)${SPAN}$|^(?:do i have|are there) any (?:clashes|overlaps|conflicts)${SPAN}$|^(?:does|is) anything (?:clash|clashing|overlap|overlapping)(?: on my calendar)?${SPAN}$`),m=>({type:'calendar',op:'conflicts',span:span(m[1]||m[2]||m[3]||m[4])})],
  // Invitations and moved meetings: straight answers, not a list of everything.
  [/^(?:which|what) (?:meeting )?(?:invitations|invites|meetings) (?:havent i|have i not|did i not|didnt i|do i still (?:need|have) to|do i need to) (?:answer(?:ed)?|repl(?:y|ied) to|respond(?:ed)? to|accept(?:ed)?)(?: yet)?$|^(?:do i have|are there|have i got) (?:any )?(?:unanswered|open|pending|new) (?:meeting )?(?:invitations|invites)$|^(?:do i have|have i got) (?:any )?(?:meeting )?(?:invitations|invites)(?: to (?:answer|reply to|respond to|accept))?$|^(?:(?:are there|do i have) )?(?:any )?(?:meeting )?(?:invitations|invites) (?:waiting(?: for me| for my answer| for an answer)?|(?:that )?i (?:havent|have not) (?:answered|replied to|responded to|accepted)(?: yet)?)$|^(?:show(?: me)? )?(?:my )?(?:unanswered|pending|open) (?:meeting )?(?:invitations|invites)$/,()=>({type:'calendar',op:'invitations',span:'week'})],
  [new RegExp(`^(?:did|have|has|were|was|are) (?:any|some)(?: of)?(?: my| the)? ${MEET} (?:been |get |got |gotten )?(?:move|moved|moving|change|changed|reschedule|rescheduled)(?: time)?${SPAN}$|^(?:which|what) ${MEET} (?:have |were |are |got |have been )?(?:been )?(?:moved|rescheduled|changed)${SPAN}$|^(?:has|did|was|is) my (?:[a-z0-9]+ ){0,3}(?:stand ?up|meeting|call|sync|review|one on one|1 on 1|1:1|class|lesson|session|check in|catch up) (?:been |get |got )?(?:move|moved|reschedule|rescheduled)(?: (?:today|tomorrow|this week))?$|^(?:did|has) anything (?:been |get |got )?(?:move|moved|rescheduled) (?:on|in) my calendar$`),()=>({type:'calendar',op:'moved',span:'week'})],
  // The morning brief.
  [new RegExp(`^(?:send|give|tell|read|show) me (?:a |an |my |the )?${REPORT} (?:every|each) (morning|day|weekday)( at [0-9: ]+(?:am|pm)?)?$`),m=>`Tolby, brief me every ${m[1]}${m[2]||''}`],
  [new RegExp(`^(?:every|each) (morning|day|weekday)( at [0-9: ]+(?:am|pm)?)? (?:send|give|tell|read|show) me (?:a |an |my |the )?${REPORT}$`),m=>`Tolby, brief me every ${m[1]}${(m[2]||'').trimEnd()}`],
  [new RegExp(`^(?:send|give) me (?:a |my |the )?(?:daily|morning) (?:summary|briefing|brief|rundown|overview|recap)( at [0-9: ]+(?:am|pm)?)$`),m=>`Tolby, brief me every day${m[1]}`],
  [/^(?:stop|quit) (?:briefing me|sending me (?:the|my) (?:morning |daily )?(?:brief|briefing|summary))(?: (?:every|each|in the) (?:morning|day))?$|^(?:i )?(?:dont (?:want|need)|no more) (?:the |my |a |any )?(?:morning |daily )(?:brief|briefing|briefs|summary)(?: anymore| any more)?$/,()=>'Stop my morning brief'],
  // “This page” has no address Talby can see, so it asks for it instead of letting an AI promise to watch.
  [/^(?:watch|monitor|track|keep an eye on|keep watching) (?:this|that|the) (?:web ?)?(?:page|site|website|price|product|item|listing)(?: (?:and )?(?:tell|let|notify) me(?: know)? (?:when|if) .{2,60})?$|^(?:tell|let|notify|alert) me(?: know)? (?:when|if|once|as soon as) (?:(?:it|this|that)(?:s| is| comes| gets)? (?:back )?in stock|(?:its|it is|this is|thats|it comes|this comes) back(?: in stock)?|the price(?: of (?:this|it|that))? (?:drops|falls|goes down|changes)|(?:this|that|the) (?:web ?)?(?:page|site|website) changes)$/,
    ()=>({type:'clarify',message:'Which page? Copy its address and say “Watch https://… and tell me when it changes”. You can also say “when it mentions in stock” or “when the price drops below 80”.',clarification:{kind:'command'}})],
  // Peace and quiet. With no end said it is two hours, and the answer says until when.
  [PAUSE,(m,now)=>{const r=(m[1]||'').replace(/^till /,'until ').replace(/^for the next /,'for ');
    if(!r)return 'Tolby, quiet for 2 hours';
    if(/^(?:now|right now|for now|for a (?:bit|while|moment|sec|second|minute|little while))$/.test(r))return 'Tolby, quiet for 1 hour';
    if(/^(?:today|tonight|this evening|for (?:the rest of )?(?:the|to)?(?:day| ?day| ?night| evening))$|^for the rest of (?:the day|today|the evening)$|^until (?:the )?morning$/.test(r))return 'Tolby, quiet until tomorrow';
    if(/^this morning$|^until (?:noon|midday|lunch|lunchtime)$/.test(r))return new Date(now).getHours()<12?'Tolby, quiet until 12 pm':'Tolby, quiet for 2 hours';
    if(/^for (?:half an hour|a half hour|0 5 hours?)$/.test(r))return 'Tolby, quiet for 30 minutes';
    if(/^for a couple(?: of)? hours$/.test(r))return 'Tolby, quiet for 2 hours';
    if(/^for (?:an hour and a half|1 and a half hours?|1 5 hours?)$/.test(r))return 'Tolby, quiet for 90 minutes';
    return /^(?:for|until) [a-z0-9: ]+$/.test(r)?'Tolby, quiet '+r:null;}],
  [/^you can (?:talk|speak|nudge me|bother me|disturb me|interrupt me)(?: to me)? again$|^(?:im|i am) (?:free|available) again$/,()=>'Tolby, you can talk again'],
  [/^turn (?:my )?(?:tolby|toby) (on|off)$/,m=>'Turn '+m[1]+' Tolby']
];
const OPEN=[
  [/^(?:whats next|what is next|what next|whats up next|whats coming up(?: next)?|what is coming up|what comes next|whats my next thing|what(?:s| is) (?:up )?next (?:for me|today)|what do i have next)$/,()=>'Tolby, what’s next?'],
  [/^(?:whats|what is) the most important thing(?: (?:for me |i (?:need|have) )?to do)?(?: (?:today|now|right now))*$|^what should i (?:focus on|be doing|work on|be working on|start with|tackle|do)(?: (?:first|next|now|right now|today))*$/,()=>'What should I do next?'],
  [/^(?:is there )?anything (?:urgent|important|new|i (?:need|have) to (?:know|do|deal with|take care of|worry about)|i should (?:do|worry about|be (?:worried|concerned) about)|that needs? (?:me|my attention))(?: (?:today|now|right now|for me))*$|^(?:whats|what is) (?:important|urgent|new)(?: (?:today|now|right now|for me))*$|^what (?:needs|wants) (?:me|my attention|doing|to be done)(?: today| now| right now)?$|^(?:did|have) i (?:forget|forgotten|miss|missed) (?:anything|something)(?: important| urgent)?(?: today)?$|^what (?:do i need|should i need) to know(?: today| now)?$|^(?:am i|have i been) (?:forgetting|missing) (?:anything|something)(?: today)?$|^what (?:am i|have i been) (?:missing|forgetting)(?: today)?$|^what (?:did i forget|have i forgotten)(?: today)?$|^fill me in$|^bring me up to speed$/,()=>'What did I miss?'],
  [/^why (?:are you|did you start) (?:telling|showing) me (?:this|that)$|^why am i seeing this$/,()=>'Why did you tell me that?'],
  [/^(?:that|this)(?: was|s| is) (?:not|no) (?:helpful|useful|help)$|^(?:that|this) (?:wasnt|isnt) (?:helpful|useful)$/,()=>'That wasn’t useful'],
  [/^what have you been (?:up to|doing)(?: today| lately)?$/,()=>'What did you do today?']
];
// Is the conversation with the AI still going? Then an open question belongs to it.
function talking(messages,now=Date.now()){
  const last=[...(Array.isArray(messages)?messages:[])].reverse().find(m=>m?.role==='assistant');
  return !!last&&['ai','ai-local'].includes(last.kind)&&!(Number.isFinite(last.time)&&now-last.time>TALK_MS);
}
// Returns the same request in Tolby's own words, a ready calendar question, or null.
function everyday(text,{messages=[],now=Date.now()}={}){
  if(typeof text!=='string'||text.length>120)return null;const s=tidy(text);if(!s)return null;
  for(const [re,to] of CLEAR){const m=re.exec(s);if(m)return to(m,now);}
  if(talking(messages,now))return null;
  for(const [re,to] of OPEN){const m=re.exec(s);if(m)return to(m);}
  // “Keep me posted on SpaceX”: a topic. What is yours (“my order”) is not in the news.
  const topic=/^\s*(?:(?:please|can you|could you)\s+)?(keep me (?:posted|updated|up to date) (?:on|about|with) (?!my |our |your |his |her |their |how |what |when |whether |if ).{2,60}?)(?:,?\s+please)?\s*[.!?]*\s*$/i.exec(text);
  return topic?'Tolby, '+topic[1]:null;
}
module.exports={everyday,talking,tidy};
