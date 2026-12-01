'use strict';
// Response bodies shaped like each provider's documented API. These are hand-built
// fixtures, not recordings of live calls: no paid key was available. A live call
// stays unverified until it has been checked against a real account.
const fixtures={
  anthropic:(text='Hello from Claude.',usage={input_tokens:120,output_tokens:12,cache_read_input_tokens:0,cache_creation_input_tokens:0},extra={})=>({id:'msg_fixture',type:'message',role:'assistant',content:[{type:'text',text}],stop_reason:'end_turn',usage,...extra}),
  anthropicRefusal:()=>({id:'msg_fixture',type:'message',role:'assistant',content:[],stop_reason:'refusal',stop_details:{type:'refusal',category:null,explanation:'declined'},usage:{input_tokens:50,output_tokens:0}}),
  openai:(text='Hello from OpenAI.',usage={input_tokens:110,output_tokens:10,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0},total_tokens:120})=>({id:'resp_fixture',status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}],usage}),
  openaiEmpty:()=>({id:'resp_fixture',status:'completed',output:[{type:'message',content:[{type:'output_text',text:'  '}]}],usage:{input_tokens:100,output_tokens:1,input_tokens_details:{cached_tokens:0}}}),
  google:(text='Hello from Gemini.')=>({candidates:[{content:{parts:[{text}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:100,candidatesTokenCount:8,totalTokenCount:108}}),
  chat:(text='Hello from a chat-compatible provider.')=>({choices:[{message:{role:'assistant',content:text},finish_reason:'stop'}],usage:{prompt_tokens:90,completion_tokens:9,total_tokens:99}})
};
function respond(body,status=200,headers={}){return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});}
// Routes a request URL to a scripted reply and records what was sent.
function scriptedFetcher(script){
  const calls=[];
  const fetcher=async(url,options)=>{
    const body=JSON.parse(options.body);calls.push({url,body,headers:options.headers});
    const host=new URL(url).hostname;
    const handler=script[host];
    if(!handler)throw new Error('unexpected host '+host);
    const reply=typeof handler==='function'?handler(body,calls.length):handler;
    return reply instanceof Response?reply:respond(reply);
  };
  return {fetcher,calls};
}
module.exports={fixtures,respond,scriptedFetcher};
