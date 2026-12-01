'use strict';
// Rendering a model's link never navigates the privileged Talby renderer.
// A deliberate link click may open a public HTTP(S) destination in the browser.
function externalLink(value){
  if(typeof value!=='string'||value.length>2048||/[\u0000-\u0020\u007f]/.test(value))throw new Error('This link cannot be opened.');
  let url;try{url=new URL(value);}catch{throw new Error('This link cannot be opened.');}
  const host=url.hostname.toLowerCase().replace(/^\[|\]$/g,'');
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||!host||!host.includes('.')||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal')||host.includes(':')||/^\d+(?:\.\d+){3}$/.test(host))throw new Error('Open local destinations from the main application.');
  return url.href;
}
module.exports={externalLink};
