'use strict';
// Pip the sandpiper: Tolby's character (Talby keeps the turtle). A small shorebird that runs the tideline and picks up
// what the water left behind, which is exactly Tolby's job: noticing what you might have missed.
// Drawn on a pixel grid like the turtle, with no inline styles (the window's policy forbids them): colours come from
// classes in pip.css. States: idle (standing), scan (head bobs), found (lifts a shell), sleep (head tucked).
window.TalbyPip=(()=>{
  const GRID=[
    '..................',
    '..........ddd.....',
    '.........ddddd....',
    '.........ddkddoooo',
    '.........ddwwd....',
    '.....dddddwwww....',
    '..dddddddbwwwww...',
    '.ddddddbbbwwwww...',
    '..dddbbbbwwwww....',
    '....bbbbwwww......',
    '......l..l........',
    '......l..l........',
    '.....ll.ll........'
  ];
  const TONES=['sand','sky','moss','rose','violet'];
  const rects=(rows,from,to)=>{let out='';for(let y=from;y<to;y++){const row=rows[y];for(let x=0;x<row.length;x++){const c=row[x];if(c!=='.')out+=`<rect class="pip-${c}" x="${x}" y="${y}" width="1" height="1"/>`;}}return out;};
  // Head rows (0-4) move on their own; the body (5-12) stays put.
  function svg(state='idle',tone='sand'){
    const t=TONES.includes(tone)?tone:'sand',s=['idle','scan','found','sleep','done'].includes(state)?state:'idle';
    return `<svg class="pip" data-state="${s}" data-tone="${t}" viewBox="0 0 18 13" shape-rendering="crispEdges" aria-hidden="true"><g class="pip-body">${rects(GRID,5,13)}</g><g class="pip-head">${rects(GRID,0,5)}<g class="pip-shell"><rect class="pip-s" x="16" y="4" width="2" height="1"/><rect class="pip-s" x="17" y="5" width="1" height="1"/></g></g><g class="pip-tick"><rect class="pip-t" x="0" y="1" width="1" height="1"/><rect class="pip-t" x="1" y="2" width="1" height="1"/><rect class="pip-t" x="2" y="1" width="1" height="1"/><rect class="pip-t" x="3" y="0" width="1" height="1"/></g></svg>`;
  }
  // Pip's names for the state it is in, for the screen reader. Pip itself is decoration; the sentence beside it is the message.
  const LABEL={idle:'Tolby is quiet',scan:'Tolby is looking',found:'Tolby noticed something',sleep:'Tolby is resting',done:'Tolby finished'};
  return {svg,TONES,LABEL,GRID};
})();
