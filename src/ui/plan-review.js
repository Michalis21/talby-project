'use strict';
// Review card for a plan Talby proposed. Nothing runs until the person chooses Run plan.
// Once the plan runs, the action panel shows each step's execution and verification.
(()=>{
  const byId=id=>document.getElementById(id);
  const card=byId('plan-review');
  if(!card)return;
  const thread=byId('thread'),list=byId('plan-review-steps'),status=byId('plan-review-status'),error=byId('plan-review-error');
  const run=byId('plan-review-run'),cancel=byId('plan-review-cancel');
  let shown=null,busy=null,stepsKey='';

  const text=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
  const reviewable=plan=>plan&&plan.state==='review'&&typeof plan.id==='string'&&Array.isArray(plan.steps)&&plan.steps.length?plan:null;

  function setBusy(action){
    busy=action;
    run.disabled=!!action;cancel.disabled=!!action;
    text(run,action==='run'?'Starting…':'Run plan');
    text(cancel,action==='cancel'?'Cancelling…':'Cancel');
    card.setAttribute('aria-busy',String(!!action));
  }

  function renderSteps(plan){
    const key=JSON.stringify(plan.steps.map(step=>[step.label,step.risk]));
    if(key===stepsKey)return;
    stepsKey=key;
    list.replaceChildren(...plan.steps.map(step=>{
      const item=document.createElement('li'),label=document.createElement('span');
      label.dir='auto';label.textContent=String(step.label||'');item.append(label);
      if(step.risk==='high'){
        const note=document.createElement('small');note.textContent='Creates or changes something on this PC';
        item.dataset.risk='high';item.append(note);
      }
      return item;
    }));
  }

  function update(state,follow){
    const plan=reviewable(state.plan);
    if(!plan){
      const hadFocus=card.contains(document.activeElement);
      card.hidden=true;shown=null;stepsKey='';list.replaceChildren();
      if(busy)setBusy(null);
      if(hadFocus)byId('command')?.focus({preventScroll:true});
      return;
    }
    const fresh=shown!==plan.id;
    if(fresh){shown=plan.id;setBusy(null);text(error,'');}
    renderSteps(plan);
    const changes=plan.steps.filter(step=>step.risk==='high').length;
    text(status,`${plan.steps.length} ${plan.steps.length===1?'step':'steps'}. Nothing runs until you choose Run plan.${changes?` ${changes===1?'One step changes':changes+' steps change'} something on this PC.`:''}`);
    card.hidden=false;
    if(fresh&&follow&&!card.contains(document.activeElement))thread.scrollTop=thread.scrollHeight;
  }

  async function choose(action){
    if(!shown||busy)return;
    const id=shown,focused=card.contains(document.activeElement);
    setBusy(action);text(error,'');
    try{
      if(typeof window.talby.plan!=='function')throw new Error('Update Talby to run reviewed plans.');
      await window.talby.plan({id,action});
      if(action==='cancel'&&shown===id){card.hidden=true;shown=null;}
      if(focused&&(!shown||shown===id))byId('command')?.focus({preventScroll:true});
    }catch(failure){
      if(shown!==id)return;
      text(error,failure.message);
      setBusy(null);
      if(focused)(action==='run'?run:cancel).focus({preventScroll:true});
    }finally{if(shown===id&&busy===action)setBusy(null);}
  }

  run.onclick=()=>choose('run');
  cancel.onclick=()=>choose('cancel');
  card.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||busy||card.hidden)return;
    event.preventDefault();event.stopPropagation();choose('cancel');
  });
  window.TalbyPlanReview={update};
})();
