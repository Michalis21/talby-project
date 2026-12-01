'use strict';
const {timingSafeEqual}=require('node:crypto');
const {hash,fail}=require('./policy.cjs');
const fs=require('node:fs'),path=require('node:path');
function requireAdmin(header,configured){
  const supplied=header?.match(/^Bearer ([A-Za-z0-9_-]{32,200})$/)?.[1];
  if(typeof configured!=='string'||!/^[A-Za-z0-9_-]{32,200}$/.test(configured)||!supplied||!timingSafeEqual(Buffer.from(hash(supplied)),Buffer.from(hash(configured))))fail(403,'admin','Operator access required.');
}
function adminAsset(url,res){
  const files={'/admin':['index.html','text/html'],'/admin/dashboard.js':['dashboard.js','text/javascript'],'/admin/dashboard.css':['dashboard.css','text/css']};
  if(!Object.hasOwn(files,url))return false;const [file,type]=files[url];
  // Read before writing headers, so a missing asset is a clean 404 instead of a half-sent response.
  let body;try{body=fs.readFileSync(path.join(__dirname,'admin',file));}catch{return false;}
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.writeHead(200,{'Content-Type':`${type}; charset=utf-8`});res.end(body);return true;
}
module.exports={requireAdmin,adminAsset};
