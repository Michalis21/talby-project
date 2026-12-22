'use strict';
// A deterministic example is safe to show while editing. No prompt, audio or
// network request is sent, and previewing never writes the user's preferences.
window.TalbyPreferenceExample = (()=>{
  // Talby is English-first: the example is always in English, whatever the reply language is.
  const copy={
    question:'My train leaves at 9. When should I leave?',
    concise:'8:20, if the walk takes 25 minutes.',
    balanced:'Leave at 8:20. A 25-minute walk gets you there 15 minutes early.',
    detailed:'Leave at 8:20 for a 25-minute walk. You’ll reach the station at 8:45, with 15 minutes to find your platform before the 9:00 train.'
  };
  function mount(form){
    const length=form.querySelector('#personal-length');
    const sample=document.createElement('figure');
    sample.className='preference-example';
    sample.innerHTML='<figcaption>Example reply</figcaption><div><p></p><blockquote aria-live="polite" aria-atomic="true"></blockquote></div>';
    form.querySelector('.dialog-actions').before(sample);
    const line=sample.querySelector('blockquote'),question=sample.querySelector('p');
    const reduced=matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
    let reveal;
    function show(){
      question.textContent=copy.question;
      const next=copy[length.value]||copy.balanced;
      if(next===line.textContent)return;
      reveal?.cancel();
      if(line.textContent&&!reduced.matches&&document.documentElement.dataset.motion!=='reduce'){
        reveal=line.animate([{opacity:.76,transform:'translateY(3px)'},{opacity:1,transform:'none'}],
          {duration:155,easing:'cubic-bezier(.2,.8,.2,1)'});
      }
      line.textContent=next;
    }
    length.addEventListener('change',show);
    show();
    return show;
  }
  return {mount};
})();
