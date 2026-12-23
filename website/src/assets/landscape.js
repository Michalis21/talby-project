// The scenery is painted at pixel-art resolution on resize. Scrolling moves the planes.
;(()=>{
 const section=document.querySelector('.journey');
 if(!section)return;
 const $=s=>document.querySelector(s),field=$('.field'),layers=[...field.querySelectorAll('canvas')],end=$('.evening canvas'),traveller=$('.traveller'),pause=$('.freeze'),pref=matchMedia('(prefers-reduced-motion: reduce)');
 const clamp=x=>Math.min(1,Math.max(0,x)),smooth=x=>clamp(x)**2*(3-2*clamp(x)),slider=$('.slider input');
 function compare(){slider.parentElement.style.setProperty('--pct',slider.value+'%');slider.setAttribute('aria-valuetext',slider.value+'% original, '+(100-slider.value)+'% arranged')}
 if(slider){slider.oninput=compare;compare();}
 const reminder=$('.reminder'),example=$('#sample-reminder');
 reminder.onclick=()=>{example.hidden=!example.hidden;reminder.setAttribute('aria-expanded',String(!example.hidden));reminder.textContent=example.hidden?'Preview reminder':'Dismiss example'};

 let seed;
 const rnd=()=>((seed=seed*16807%2147483647)/2147483647);
 function art(canvas,depth,dusk=false,box=canvas){
 const unit=innerWidth<600?2:3;
 const w=Math.ceil(box.clientWidth/unit),h=Math.ceil(box.clientHeight/unit);
 if(!w||!h||canvas.dataset.size===w+'x'+h)return;
 canvas.dataset.size=w+'x'+h;
 canvas.width=w;canvas.height=h;
 const c=canvas.getContext('2d');
 // All marks are opaque, axis-aligned pixels. Paint the layer in one upload.
 const image=c.createImageData(w,h),pixels=new Uint32Array(image.data.buffer);
 const palette=new Map();
 function pack(hex){
   const rgb=parseInt(hex.slice(1),16);
   return new Uint32Array(Uint8Array.of(rgb>>16,rgb>>8,rgb,255).buffer)[0];
 }
 seed=19+depth;
 function mark(x,y,a,b,color){
   const left=Math.max(0,Math.floor(x)),right=Math.min(w,Math.floor(x)+Math.ceil(a));
   const bottom=Math.min(h,Math.floor(y)+Math.ceil(b));
   if(right<=left)return;
   if(!palette.has(color))palette.set(color,pack(color));
   const value=palette.get(color);
   for(let j=Math.max(0,Math.floor(y));j<bottom;j++){
     let start=j*w+left;
     if(right===left+1)pixels[start]=value;
     else pixels.fill(value,start,j*w+right);
   }
 }
 function oval(x,y,r,col,aspect=.65){
 for(let j=-Math.floor(r*aspect);j<=r*aspect;j++){
 const z=Math.sqrt(Math.max(0,r*r-j*j/aspect**2));mark(x-z,y+j,2*z,1,col)
 }}
 function cloud(x,y,r){
 for(let j=-5;j<=5;j++){let size=(1-Math.abs(j)*.14)*r*(.7+rnd()*.6);
 oval(x+j*r*.46,y,size,'#faf8df');oval(x+j*r*.46,y-2,size*.94,'#fffef1')}
 mark(x-2.8*r,y,5.6*r,3,'#fffef1');mark(x-3.5*r,y+4,6*r,1,'#fffdf0')
 }
 function pine(x,y,r,p){
 mark(x-1,y-r*.6,2,r*.66,p[0]);
 for(let j=0;j<r*.8;j++){
 const b=(.09+j/r*.25)*r*(.74+.28*Math.sin(j/r*24))*(.8+rnd()*.3);
 mark(x-b,y-r+j,2*b,1,p[0]);mark(x-b,y-r+j,b*(.73+rnd()*.53),1,p[1])
 }}
 function tree(x,y,r){
 mark(x-r*.045,y-r*.64,r*.09,r*.66,'#4e5034');
 for(let i=0;i<38;i++){
 let a=rnd()*Math.PI*2,l=Math.sqrt(rnd()),dx=Math.cos(a)*r*l*.49,dy=Math.sin(a)*r*l*.39;
 let k=r*(.1+rnd()*.09),xx=x+dx,yy=y-r*.73+dy;
 oval(xx,yy,k,'#235b43',.92);oval(xx-1,yy-k*.23,k*.95,'#3f8149',.85);
 if(dy<r*.13){oval(xx-k*.22,yy-k*.55,k*.74,'#78aa42');oval(xx-k*.4,yy-k*.84,k*.42,'#a8c94e')}
 }}
 if(depth===0){cloud(.035*w,(w<260?.485:.39)*h,Math.min(25,w*.05));cloud(.977*w,(w<260?.49:.30)*h,Math.min(21,w*.054));cloud(.79*w,.54*h,w*.018);cloud(.26*w,.56*h,w*.012);

 }
 if(depth===1||dusk){
 const palettes=dusk?['#e6b29a','#c28e84','#94737b','#635e70']:['#b9d1b3','#9bc4ad','#72aa9d','#4d8c85'];
 palettes.forEach((v,j)=>{for(let x=0;x<w;x++){
 let t=x/w,y=h*(.61+j*.044-.16*Math.abs(t-.5)+.034*Math.cos(t*10-j*2.7)+.008*Math.sin(29*t+j*4)+.003*Math.sin(110*t+j));
 mark(x,y,1,h,v);if(j>1&&rnd()<.3)pine(x,y+3,rnd()*7,[v,v])
 }});
 }
 if(depth===2||dusk){
 for(let x=0;x<w;x++){
 const t=x/w,y=h*(.77+.037*Math.sin(t*7+.9)-.11*Math.abs(t-.5));
 mark(x,y,1,h,dusk?'#585867':'#689b4e');
 if(rnd()<.48)pine(x,y+4,6+Math.pow(Math.abs(t-.5)*2,2)*rnd()*h*.16,dusk?['#574f5b','#946865']:['#346e55','#52834f'])
 }
 for(let [t,r] of [[.055,.20],[.16,.093],[.865,.125],[.952,.22]]){
 if(w<245&&r<.15)continue;
 if(dusk)pine(w*t,h*.81,h*r,['#3d4452','#645462']);else tree(t*w,h*.802,Math.min(h*r,w*.165))
 }}
 if(depth===3||dusk){
 for(let x=0;x<w;x++){
 const t=x/w,y=h*(.785+.043*Math.cos(t*7-.31)+.002*Math.sin(x*3));
 mark(x,y,1,h,dusk?'#464353':'#76a844');mark(x,y,1,h*.036+rnd()*3,dusk?'#986a65':'#c4da61');
 for(let k=0;k<8;k++)mark(x,y+Math.pow(rnd(),2)*h*.19,1+rnd()*2,1,dusk?'#785866':rnd()<.5?'#b4cf59':'#679a42')
 }
 }
 if(depth===4||dusk){
 for(let x=0;x<w;x++){
 let y=h*(.94-.16*Math.abs(x/w-.5)+.021*Math.sin(x/w*12));
 mark(x,y,1,h,dusk?'#303b49':'#416f3a');
 for(let i=0;i<10;i++){let b=y+rnd()*(h-y),sz=rnd()*6;mark(x,b-sz,1,sz,dusk?'#41434c':rnd()<.5?'#679935':'#54863b');mark(x-1,b-sz,1,1,dusk?'#7b5858':'#94b838')}
 }
 for(let i=0;i<w*.78;i++){
 let x=rnd()*w,y=h*(.89-.11*Math.abs(x/w-.5)+rnd()*.18),r=rnd()<.86?1:2;
 if(Math.abs(x-w*.5)<19&&y<h*.91)continue;
 mark(x,y,1,4*r,dusk?'#353d42':'#356230');mark(x+1,y+2,1,1,'#98b944');
 let v=dusk?'#e69a72':['#fffef5','#ffd04a','#fff2c3','#ff9951','#fffceb'][Math.floor(rnd()*5)];
 mark(x-r,y,r*2+1,r,v);mark(x,y-r,r,2*r+1,v);mark(x,y,1,1,'#ffb945')
 }}
 c.putImageData(image,0,0);
 }
 // Composite the same scenery at the panel's native aspect ratio, once per size.
 const panels = section.ownerDocument.querySelectorAll('.proof-view canvas');
 const tile = document.createElement('canvas');
 const cache = document.createElement('canvas');
 const fit = new ResizeObserver(entries=>{
   for (const {target} of entries) {
     const key=target.clientWidth+'x'+target.clientHeight;
     if(!target.clientWidth||!target.clientHeight||target.dataset.size===key) continue;
     if (cache.dataset.size!==key) {
       for(let i=0;i<5;i++){
         delete tile.dataset.size;
         art(tile,i,false,target);
         if(!i){cache.width=tile.width;cache.height=tile.height}
         cache.getContext('2d').drawImage(tile,0,0);
       }
       cache.dataset.size=key;
     }
     target.width=cache.width;
     target.height=cache.height;
     target.getContext('2d').drawImage(cache,0,0);
     target.dataset.size=key;
   }
 });
 const nearPanel = new IntersectionObserver(entries=>{
   for(const entry of entries) {
     if(entry.isIntersecting) fit.observe(entry.target);
     else fit.unobserve(entry.target);
   }
 },{rootMargin:'500px'});
 panels.forEach(canvas=>nearPanel.observe(canvas));
 // Keep scrolling native. Only the decorative camera follows the input with inertia.
 const intro=$('.opening-copy'),depths=[.035,.10,.21,.39,.66];
 let paused=false,raf=0,px=0,pointer=0,focus=0,last=0;
 let visible=true,evening=false,dirty=true,progress=0,sunset=0;
 const moving=()=>!paused&&!pref.matches&&!document.hidden;
 const wind=(el,frames,duration)=>el.animate(frames,{duration,iterations:Infinity,direction:'alternate',easing:'ease-in-out'});
 const winds=layers[0].animate&&!pref.matches?[
  wind(layers[0],[{translate:'-1.6% 0'},{translate:'1.6% 0'}],42000),
  wind(layers[4],[{translate:'-1px 0'},{translate:'2px 1px'}],4100)
 ]:[];
 function schedule(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame)}
 function frame(now){
  raf=0;
  const h=field.offsetHeight;
  if(!h)return;
  if(dirty){
   progress=clamp(-section.getBoundingClientRect().top/h);
   sunset=clamp((innerHeight-end.getBoundingClientRect().top)/(innerHeight+end.clientHeight));
   dirty=false;
  }
  const elapsed=last?Math.min(64,now-last):16;
  last=now;
  const active=moving()&&visible;
  const target=active?smooth(progress):0;
  const cursor=active?pointer:0;
  focus=active?focus+(target-focus)*(1-Math.exp(-elapsed/132)):0;
  px=active?px+(cursor-px)*(1-Math.exp(-elapsed/205)):0;
  if(Math.abs(target-focus)<.00025)focus=target;
  if(Math.abs(cursor-px)<.001)px=cursor;
  // Contrast and hit targets follow the document, even on a large scroll jump.
  field.style.opacity=pref.matches?1:1-smooth((progress-.055)/.945);
  traveller.style.opacity=pref.matches?1:1-smooth((progress-.065)/.38);
  const faded=!pref.matches && progress>.29;
  if(traveller.inert!==faded)traveller.inert=faded;
  // Move copy out of frame at full contrast. Keyboard targets remain stationary.
  intro.style.transform=active&&!intro.matches(':focus-within')?'translateY('+(-smooth(progress/.6)*h*.06)+'px)':'none';
  layers.forEach((plane,i)=>{
   const z=depths[i];
   plane.style.transform='translate3d('+(-px*(i+1)*2.2)+'px,'+(-z*focus*h*.105)+'px,0) scale('+(1+focus*z)+')';
  });
  traveller.style.transform='translate(calc(-50% - '+(px*5)+'px),'+(-focus*h*.11)+'px) scale('+(1+focus*.20)+')';
  end.style.transform=evening&&moving()?'scale('+(1+.055*(1-smooth(sunset)))+')':'none';
  if(focus!==target||px!==cursor)schedule();else last=0;
 }
 function changed(){dirty=true;schedule()}
 new ResizeObserver(()=>{layers.forEach((canvas,i)=>art(canvas,i));changed()}).observe(field);
 // The sunset is many screens below the fold. Avoid painting it on start-up.
 const duskSize=new ResizeObserver(()=>{art(end,5,true);changed()});
 const nearDusk=new IntersectionObserver(([entry])=>{
   if(entry.isIntersecting)duskSize.observe(end);
   else duskSize.disconnect();
 },{rootMargin:'100% 0px'});
 nearDusk.observe(end);
 window.addEventListener('scroll',()=>{if(visible||evening)changed()},{passive:true});
 window.addEventListener('pointermove',ev=>{
  if(visible&&moving()&&ev.pointerType==='mouse'){pointer=ev.clientX/innerWidth-.5;schedule()}
 },{passive:true});
 document.documentElement.addEventListener('pointerleave',()=>{pointer=0;schedule()});
 intro.addEventListener('focusin',schedule);
 intro.addEventListener('focusout',schedule);
 function state(){
  const stop=!moving()||!visible;
  section.classList.toggle('stopped',stop);
  document.body.classList.toggle('stopped',paused||pref.matches);
  winds.forEach(a=>stop?a.pause():a.play());
  changed();
 }
 const observer=new IntersectionObserver(entries=>{
  for(const entry of entries){
   if(entry.target===field)visible=entry.isIntersecting;
   if(entry.target===end)evening=entry.isIntersecting;
  }
  state();
 });
 observer.observe(field);observer.observe(end);
 pref.addEventListener('change',state);
 document.addEventListener('visibilitychange',state);
 pause.onclick=()=>{
  paused=!paused;
  pause.setAttribute('aria-pressed',String(paused));
  pause.setAttribute('aria-label',paused?'Resume landscape':'Pause landscape');
  pause.querySelector('path').setAttribute('d',paused?'M6 4L20 12L6 20Z':'M6 4h4v16H6zM14 4h4v16h-4z');
  state()
 };
 state();
})();
