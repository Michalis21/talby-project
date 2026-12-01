'use strict';
// Sample the shipped vector so the shell plates, eye and walking pose stay on model.
(() => {
  const width = 560, height = 336;
  const inks = ['#2b4635','#395e46','#527657','#6a896a','#477879','#1e5448'];
  const letters = '.:+*x#';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => reduceMotion.matches || document.documentElement.dataset.motion==='reduce' ||
    document.documentElement.dataset.mascot==='still';
  const clamp = value => Math.max(0, Math.min(1, value));
  const smooth = value => value * value * (3 - 2 * value);
  let particles, atlas;
  function prepare(body) {
    if (particles) return;
    const mask = document.createElement('canvas');
    mask.width = 224; mask.height = 168;
    const ctx = mask.getContext('2d',{willReadFrequently:true});
    ctx.scale(2,2);
    for (const path of body.querySelectorAll('path')) {
      if (path.matches('.eye-happy,.eye-sleepy')) continue;
      const shape = new Path2D(path.getAttribute('d'));
      const fill = path.closest('[fill]')?.getAttribute('fill');
      if (fill && fill !== 'none') {ctx.fillStyle = fill; ctx.fill(shape);}
      if (path.hasAttribute('stroke')) {
        ctx.strokeStyle = path.getAttribute('stroke'); ctx.lineWidth = +path.getAttribute('stroke-width') || 1;
        ctx.stroke(shape);
      }
    }
    const pixels = ctx.getImageData(0,0,224,168).data;
    const sheet = document.createElement('canvas');
    sheet.width = 16 * inks.length; sheet.height = 16;
    const brush = sheet.getContext('2d');
    brush.font = 'bold 12px Consolas, monospace'; brush.textAlign = 'center';
    inks.forEach((ink,i) => {brush.fillStyle = ink; brush.fillText(letters[i],i*16+8,12);});
    const points = [];
    for (let y=1;y<168;y+=4) for (let x=1;x<224;x+=3) {
      const index=(y*224+x)*4;
      if (pixels[index+3]<120) continue;
      const noise=((x*71+y*53+x*y*3)%277)/277;
      const light=pixels[index]/255;
      const ridge=(Math.sin(x*.06-y*.13)+1)/2;
      points.push({x:(x-124)*2.12,y:(y-89)*2.12,phase:noise*2*Math.PI,
        depth:.4+noise*.6,delay:noise*.18+(x>147?.16:0),
        ink:light>.65?Math.min(5,Math.floor(3+ridge*2+noise)):Math.floor(ridge*1.6+noise*.9)});
    }
    particles=points; atlas=sheet;
  }
  class Awakening extends HTMLElement {
    connectedCallback() {
      this.innerHTML=window.TalbyVisual.turtle()+'<canvas width="560" height="336"></canvas>';
      this.canvas=this.querySelector('canvas');
    }
    disconnectedCallback() {this.finish();}
    finish() {cancelAnimationFrame(this.frame);this.dataset.scene='rest';}
    play(done) {
      try {
        if (still()) {done();return;}
        prepare(this.querySelector('.turtle-body'));
        const ctx=this.canvas.getContext('2d');
        if (!ctx) {done();return;}
        this.dataset.scene='forming';
        const start=performance.now();
        const stride=(navigator.hardwareConcurrency||4)<=4?2:1;
        const halo=ctx.createRadialGradient(width/2,height/2,12,width/2,height/2,192);
        halo.addColorStop(0,'#adc2a6');
        halo.addColorStop(.54,'#aabfb3');
        halo.addColorStop(1,'#c2d2bd00');
        let last=-100;
        const paint=now=>{
          if (!this.isConnected || !this.closest('dialog')?.open) {this.finish();return;}
          const age=(now-start)/1000;
          if (age>=6.4 || document.hidden || still()) {done();return;}
          if (now-last>=32) {
            last=now;ctx.clearRect(0,0,width,height);
            const swell=smooth(clamp(age/1.7));
            const landing=smooth(clamp((age-5.25)/1.12));
            const orbit=smooth(clamp((age-.18)/2.5));
            ctx.globalAlpha=(.18+.32*orbit)*(1-landing*.75);
            ctx.fillStyle=halo;ctx.fillRect(0,0,width,height);
            const beam=-260+535*smooth(clamp((age-3.2)/2.1));
            for(let i=0;i<particles.length;i+=stride){
              const p=particles[i], settle=smooth(clamp((age-1.0)/2.8-p.delay));
              const angle=p.phase+age*(1-settle)*.92;
              const r=swell*(1-settle)*p.depth;
              const x=width/2+Math.cos(angle)*r*215+p.x*settle;
              const y=height/2+(Math.sin(angle)*100+Math.cos(angle)*26)*r+p.y*settle;
              const light=Math.max(0,1-Math.abs(p.x-p.y*.35-beam)/39)*settle;
              const size=4.8+p.depth*3.4+light*1.2;
              const ink=Math.min(5,p.ink+Math.floor(light*2.7));
              const opacity=(.46+.47*p.depth+light*.07)*(1-landing*.65);
              if(stride===1&&i%5===0&&r>.12){
                ctx.globalAlpha=opacity*.27;
                ctx.drawImage(atlas,p.ink*16,0,16,16,x-10*r,y+6*r,size*.85,size*.85);
              }
              ctx.globalAlpha=opacity;
              ctx.drawImage(atlas,ink*16,0,16,16,x-size/2,y-size/2,size,size);
            }
            if(age>5.5)this.dataset.scene='landing';
          }
          this.frame=requestAnimationFrame(paint);
        };
        this.frame=requestAnimationFrame(paint);
      } catch {done();}
    }
  }
  customElements.define('talby-awakening',Awakening);
})();
