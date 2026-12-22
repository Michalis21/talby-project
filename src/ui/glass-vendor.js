/*! Liquid Glass UI · eb79ea775ff7f099145a2731c4468dc756337fbf
MIT License

Copyright (c) 2026 Bilal Abdullah Gürşen

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
 */
var TalbyGlass=(()=>{var l=Object.defineProperty;var w=Object.getOwnPropertyDescriptor;var v=Object.getOwnPropertyNames;var y=Object.prototype.hasOwnProperty;var M=(e,t)=>{for(var o in t)l(e,o,{get:t[o],enumerable:!0})},S=(e,t,o,r)=>{if(t&&typeof t=="object"||typeof t=="function")for(let a of v(t))!y.call(e,a)&&a!==o&&l(e,a,{get:()=>t[a],enumerable:!(r=w(t,a))||r.enumerable});return e};var E=e=>S(l({},"__esModule",{value:!0}),e);var k={};M(k,{SPRINGS:()=>x,stepSpring:()=>p});function p(e,t,{omega:o,zeta:r},a){let s=e.x-t;if(r>.9995){let n=e.v+o*s,i=Math.exp(-o*a);e.x=t+(s+n*a)*i,e.v=(e.v-o*n*a)*i}else{let n=o*Math.sqrt(1-r*r),i=(e.v+r*o*s)/n,h=Math.exp(-r*o*a),c=Math.cos(n*a),f=Math.sin(n*a),m=(s*c+i*f)*h;e.x=t+m,e.v=h*n*(i*c-s*f)-r*o*m}let u=Math.max(1,Math.abs(t)),d=Math.abs(e.x-t)<5e-4*u&&Math.abs(e.v)<.005*u;return d&&(e.x=t,e.v=0),!d}var g={amount:3.55,stack:3,select:.45,selectReach:1.6,selectSpread:1.2,selectLeave:.5,reach:1.65,spread:3,hold:.2,riseSpeed:60,fadeSpeed:5.5,spreadSpeed:5,cover:.9,coverUntil:.1,coverFadeSpeed:10,halo:.35};var T={...g,reach:.7,spread:.7,riseSpeed:24,coverUntil:.5};var b={...g,stack:3.5,hold:.5},B={...T,stack:b.stack,hold:b.hold};var x={press:{omega:16,zeta:.6},hoverX:{omega:17,zeta:.42},hoverY:{omega:12,zeta:.34},dropletOut:{omega:5,zeta:.72},dropletIn:{omega:13,zeta:.7},budBody:{omega:9,zeta:.6},budOut:{omega:10.8,zeta:.75},budIn:{omega:31.46,zeta:1},slide:{omega:14,zeta:.75},drag:{omega:40,zeta:.999}};return E(k);})();
