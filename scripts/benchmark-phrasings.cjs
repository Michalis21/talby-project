'use strict';
// Phrasing coverage: people never say a command the way the docs do. For each everyday action this feeds several natural
// wordings (polite, casual, filler, partial) through the router and counts how many resolve on the PC without an AI call.
// Talby side only: it says nothing about any competitor. Usage: node scripts/benchmark-phrasings.cjs [--json] [--misses]
const {previewRoute}=require('../src/core/request-routing.cjs');
const G={
 'open app':['Open Chrome','open up chrome','can you open chrome','please open chrome for me','launch chrome','start chrome','chrome please','go to chrome'],
 'volume':['Set the volume to 40','volume 40','turn the volume to 40 percent','make it louder','turn it down','volume up','a bit quieter','mute'],
 'scroll':['Scroll down','scroll down a bit','go down','page down','scroll to the top','scroll up','take me to the bottom'],
 'timer':['Set a timer for 10 minutes','timer 10 minutes','10 minute timer','wake me in 10 minutes','remind me in 10 minutes to stretch','start a ten minute timer'],
 'window':['Minimize this','minimise the window','maximize Notepad','make this full screen','close this window','put this on the left','snap this to the right'],
 'keys':['Press Control S','hit ctrl s','save it','press enter','press escape','copy that','paste it here','select everything','undo that'],
 'click':['Click Save','press the save button','click on save','hit the save button','tap save','click 3','click number 3'],
 'point':['Show me where the Save button is','point at Save','where is the save button','circle the save button','highlight Save','underline Save'],
 'search':['Search for the weather in Athens','google weather in athens','look up the weather in athens','search the web for cheap flights','weather in athens'],
 'system':['Turn on dark mode','dark mode on','switch to dark mode','turn off wifi','lock my screen','take a screenshot','screenshot please'],
 'time':['What time is it?','what is the time','tell me the time','whats the date today','what day is it'],
 'media':['Pause the music','pause','play','resume the music','next song','skip this track','previous track','stop the music'],
 'browser':['Go to youtube.com','open youtube','new tab','close this tab','go back','refresh the page','reload','open a new window'],
 'bright':['Make the screen brighter','brightness up','dim the screen','set brightness to 50','turn on night light'],
 'text':['Type hello world','type in hello world','write hello world','dictate hello','clear the field','delete that word','new line','select all and delete'],
 'files':['Open my downloads folder','show my downloads','open the documents folder','open file explorer','empty the recycle bin','find my resume'],
 'switch':['Switch to Notepad','go to notepad','bring up notepad','alt tab','switch windows','show the desktop','what apps are open'],
 'remind':['Remind me at 5 pm to call mum','remind me tomorrow at 9 to send the report','set an alarm for 7 am','wake me up at 6:30','remind me in an hour to check the oven','cancel my timer','show my timers'],
 'math':['What is 12 times 7','12 x 7','whats 15 percent of 80','convert 10 miles to km','how many euros is 50 dollars','square root of 144'],
 'notes':['Take a note buy milk','note to self call the bank','remember that my locker code is 4412','what did I note','read my notes'],
 'layout':['Put Chrome on the left and Notepad on the right','split the screen','snap this to the left','move this to the other monitor','minimize everything','restore all windows','tile my windows'],
 'email':['Open my email','check my email','compose a new email','write an email to mum','open gmail'],
 'misc':['Take me home','whats my battery','how much battery do I have','is my wifi connected','what is my ip address','how much disk space is left','open settings','open task manager'],
 'tabs':['Next tab','previous tab','switch to the next tab','close all other tabs','reopen the closed tab','go to tab 3','duplicate this tab','bookmark this page'],
 'zoom':['Zoom in','zoom out','make the text bigger','make the text smaller','reset zoom','make everything bigger'],
 'a11y':['Turn on captions','turn on high contrast','turn on the magnifier','turn on narrator','read this page to me','read it out loud','stop reading'],
 'clip':['Copy this','copy that to the clipboard','whats on my clipboard','clear my clipboard','paste as plain text','show clipboard history'],
 'cal':['Whats on my calendar today','what meetings do I have tomorrow','when is my next meeting','am I free at 3 pm','add a meeting tomorrow at 10'],
 'weather':['Whats the weather','will it rain today','do I need an umbrella','how hot is it outside'],
 'apps2':['Open Spotify','play some jazz','open calculator','open the camera','open paint','open word','open excel','close chrome','quit spotify','kill notepad'],
 'net':['Turn on bluetooth','turn off bluetooth','turn on airplane mode','connect to wifi','turn on hotspot','disconnect from wifi'],
 'power':['Put the computer to sleep','shut down','restart the computer','sign out','hibernate','turn off the screen'],
 'voice':['Start dictation','stop dictating','read this to me','read the page aloud','speak slower','be quiet','mute yourself','what can you do','help'],
 'focus':['Start a focus session','focus for 25 minutes','do not disturb','turn on focus assist','take a break'],
 'web2':['Search YouTube for lo-fi music','play lo-fi on youtube','open maps','directions to the airport','how far is paris','translate hello to spanish','define serendipity','what does ephemeral mean','news about apple','stock price of tesla'],
 'read':['Summarize this page','what is this page about','read this article to me','find on page invoice','search this page for price'],
 'files2':['Open the last file I downloaded','show my recent files','rename this file','create a new folder called taxes','open my pictures'],
 'recover':['Undo that','stop','cancel that','never mind','do that again','repeat that','what did you hear'],
};
function classify(r){if(!r||r.err)return 'error';if(['local','deterministic','control','workflow'].includes(r.route))return 'on-pc';if(r.route==='clarification')return 'asks';if(r.route==='answer')return 'ai';return String(r.route||'other');}
const rows=[];for(const [group,list] of Object.entries(G))for(const text of list){let r;try{r=previewRoute(text,{messages:[],now:200000});}catch(e){r={err:e.message};}rows.push({group,text,route:classify(r),type:r?.type||r?.kind||null});}
const onPc=rows.filter(r=>r.route==='on-pc').length;
if(process.argv.includes('--json'))console.log(JSON.stringify({rows,summary:{total:rows.length,onPc}},null,1));
else{for(const r of rows)if(!process.argv.includes('--misses')||r.route!=='on-pc')console.log(r.group.padEnd(9),r.text.padEnd(46),r.route.padEnd(6),r.type||'');console.log(`\nPhrasing coverage: ${onPc}/${rows.length} routed on the PC without an AI call`);}
