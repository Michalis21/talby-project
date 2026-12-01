'use strict';
// 108 explicitly addressable action/state visualizations. Shared motion grammar,
// distinct action geometry and state behavior; no fabricated task progress.
((factory)=>{const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else window.TalbyActionVisuals=api;})(()=>{
  const families=[
    ['timer','Time, made visible','countdown'],['reminder','A gentle nudge','orbit'],
    ['file','A page at a time','pages'],['analysis','A little clarity','bars'],
    ['report','Ready to share','document'],['website','A door to the web','window'],
    ['app','Your next workspace','tiles'],['note','A thought, kept','ink'],
    ['export','Taking your work along','send'],['search','Finding a starting point','radar'],
    ['voice','I’m all ears','wave'],['plan','One step at a time','steps']
  ];
  const phases=[['ready','Ready',0],['starting','Opening',380],['working','In motion',1200],['progress','Moving forward',320],['paused','Taking a breath',240],['finishing','Settling into place',520],['success','Complete',600],['cancelled','Set aside',240],['error','Needs your attention',360]];
  const recipes=families.flatMap(([family,title,geometry],familyIndex)=>phases.map(([phase,caption,duration],phaseIndex)=>Object.freeze({id:family+'.'+phase,family,phase,title,caption,geometry,duration,accent:['#7e89ba','#879cbd','#9a8fb8','#819dac'][familyIndex%4],phaseIndex,variant:familyIndex*9+phaseIndex+1})));
  const lookup=new Map(recipes.map(r=>[r.id,r]));
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,Number(value)||0));
  function svg(id,{progress=0,level=0,values=[],step=0,total=3}={}){
    const r=lookup.get(id);if(!r)throw new Error('Unknown Talby visualization.');progress=clamp(progress,0,1);const done=r.phase==='success',bad=r.phase==='error',p=done?1:progress;
    let art='';
    if(r.geometry==='countdown')art=`<circle class="viz-track" cx="40" cy="40" r="28"/><circle class="viz-countdown" cx="40" cy="40" r="28" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${(100*(1-p)).toFixed(3)}"/><path class="viz-hand" d="M40 40V21M40 40l12 7"/><circle cx="40" cy="40" r="2" fill="currentColor" stroke="none"/>`;
    if(r.geometry==='orbit')art=`<circle class="viz-track" cx="40" cy="40" r="25"/><g class="viz-orbit"><circle cx="40" cy="15" r="4" fill="currentColor" stroke="none"/><circle cx="17" cy="53" r="2.5" fill="currentColor" stroke="none"/></g><path class="viz-bell" d="M29 49h22l-4-7V34a7 7 0 0 0-14 0v8l-4 7zm8 5h6M40 23v3"/>`;
    if(r.geometry==='pages')art=`<rect class="viz-page back" x="18" y="15" width="35" height="45" rx="5"/><rect class="viz-page front" x="27" y="23" width="35" height="45" rx="5"/><g class="viz-lines"><path d="M35 34h17M35 41h19M35 48h13M35 55h17"/></g>`;
    if(r.geometry==='bars'){const data=values.length?values.slice(0,6).map(v=>clamp(Math.abs(v),0,1)):[];art='<path class="viz-track" d="M14 63h52M17 17v46"/>';art+=data.length?data.map((v,i)=>`<rect class="viz-bar" x="${23+i*7}" y="${58-v*35}" width="4" height="${Math.max(2,v*35)}" rx="2" style="--i:${i}"/>`).join(''):'<g class="viz-scan"><path d="M23 29h36M23 40h36M23 51h36"/><circle cx="41" cy="40" r="12"/></g>';}
    if(r.geometry==='document')art=`<path class="viz-paper" d="M23 13h25l12 12v42H23zM48 13v13h12"/><g class="viz-lines"><path d="M31 35h20M31 43h20M31 51h14"/></g><path class="viz-stamp" d="m36 58 4 4 10-10"/>`;
    if(r.geometry==='window')art=`<rect class="viz-window" x="12" y="19" width="56" height="43" rx="7"/><path class="viz-track" d="M12 30h56M20 25h1m5 0h1"/><path class="viz-door" d="M31 49h23m-8-8 8 8-8 8"/>`;
    if(r.geometry==='tiles')art=[0,1,2,3].map(i=>`<rect class="viz-tile" x="${17+(i%2)*26}" y="${17+Math.floor(i/2)*26}" width="20" height="20" rx="6" style="--i:${i}"/>`).join('');
    if(r.geometry==='ink')art=`<rect class="viz-paper" x="17" y="16" width="44" height="49" rx="6"/><path class="viz-write" pathLength="100" d="M27 32h21M27 41h25M27 50h16"/><path class="viz-pen" d="m43 55 4-11 15-15 7 7-15 15-11 4zm14-21 7 7"/>`;
    if(r.geometry==='send')art=`<path class="viz-paper" d="M17 23h30v39H17z"/><path class="viz-transfer" d="M35 43h28m-9-9 9 9-9 9"/><path class="viz-track" d="M58 59h10V24H58"/>`;
    if(r.geometry==='radar')art=`<circle class="viz-track" cx="35" cy="35" r="23"/><circle class="viz-track" cx="35" cy="35" r="13"/><path class="viz-search" d="m52 52 16 16"/><g class="viz-radar"><path d="M35 35V13"/><circle cx="44" cy="24" r="3" fill="currentColor" stroke="none"/></g>`;
    if(r.geometry==='wave')art=Array.from({length:9},(_,i)=>{const h=8+(1-Math.abs(i-4)/5)*(12+clamp(level,0,1)*30);return `<rect class="viz-wave" x="${15+i*6}" y="${40-h/2}" width="3" height="${h}" rx="1.5" style="--i:${i}"/>`;}).join('');
    if(r.geometry==='steps'){total=Math.round(clamp(total,2,6));step=clamp(step,0,total);art=`<path class="viz-track" d="M13 40h54"/>`+Array.from({length:total},(_,i)=>`<g class="viz-step" style="--i:${i}"><circle cx="${15+i*50/(total-1)}" cy="40" r="${i===Math.floor(step)?6:4}" fill="${i<step?'currentColor':'#f4f5fc'}"/>${i<step?`<path d="m${12+i*50/(total-1)} 40 2 2 4-5" stroke="white" stroke-width="1.5"/>`:''}</g>`).join('');}
    const status=done?'<g class="viz-result"><circle cx="61" cy="61" r="10" fill="#e6f0ea" stroke="#6e9783"/><path d="m56 61 4 4 6-8" stroke="#6e9783"/></g>':bad?'<g class="viz-result"><circle cx="61" cy="61" r="10" fill="#f3e8ec" stroke="#b17c91"/><path d="M61 55v7m0 4v.1" stroke="#b17c91"/></g>':'';
    return `<svg xmlns="http://www.w3.org/2000/svg" class="action-viz viz-${r.family} phase-${r.phase}" data-variant="${r.variant}" viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${art}${status}</svg>`.replace(/ style="[^"]*"/g,'');
  }
  function phaseFor(state){return ({idle:'ready',listening:'working',thinking:'working',executing:'progress',waiting:'paused',success:'success',error:'error'})[state]||'ready';}
  return Object.freeze({recipes:Object.freeze(recipes),families:Object.freeze(families),phases:Object.freeze(phases),svg,phaseFor,escapeHTML:esc});
});
