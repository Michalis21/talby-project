'use strict';

const {isIP}=require('node:net');

function navigationURL(value){
  if(typeof value!=='string'||value.length>2048||!/^https:\/\//i.test(value)||/[\s\\\u0000-\u001f\u007f]/u.test(value)){
    throw new Error('Use a complete HTTPS link for Talby Chrome.');
  }
  const url=new URL(value);
  const host=url.hostname.replace(/\.$/,'');
  if(url.protocol!=='https:'||url.username||url.password||url.port||!host.includes('.')||
    isIP(host)||host.startsWith('[')||/(?:^|\.)(?:localhost|local|internal|home\.arpa)$/i.test(host)){
    throw new Error('Open a named HTTPS website in Talby Chrome. You can open and share other pages manually.');
  }
  if(url.href.length>2048)throw new Error('Use an HTTPS link up to 2,048 characters.');
  return url.href;
}

function chromeSearchURL(query){
  if(typeof query!=='string'||!query.trim()||query.length>1000||/[\x00-\x1f\x7f]/.test(query)){
    throw new Error('Enter a search query of up to 1,000 characters for Talby Chrome.');
  }
  const url=new URL('https://www.google.com/search');
  url.searchParams.set('q',query);
  if(url.href.length>2048)throw new Error('Use a shorter search query for Talby Chrome.');
  return url.href;
}

function isChromeSearchURL(value){
  try{return value===chromeSearchURL(new URL(value).searchParams.get('q'));}
  catch{return false;}
}

function matchesChromeSearch(location,target){
  const queries=location.searchParams.getAll('q');
  return location.origin===target.origin&&location.pathname===target.pathname&&
    queries.length===1&&queries[0]===target.searchParams.get('q');
}

module.exports={navigationURL,chromeSearchURL,isChromeSearchURL,matchesChromeSearch};
