'use strict';
// Chrome readiness (CAT-A314; engine brief A04 "Chrome requirement"): the button may say "Connected" only after a live probe of the
// capability that was asked for succeeded. Everything else is a specific, honest state with one next step the person can take.
// Pure: feed it BrowserBridge.snapshot() plus the last live probe; it returns what to show and what to offer.
// Signature: it names the one thing missing ("Chrome can’t read this page type") instead of a generic "not connected".
const PROBE_FRESH_MS=5*60*1000;
const FAIL={
  'restricted-page':{message:'Chrome doesn’t let any extension read this kind of page (a settings or store page). Open an ordinary website and try again.',remedy:{label:'Open a normal page',action:'open-normal-page'}},
  'site-access':{message:'Chrome is blocking Talby on this site. Allow “On all sites” or this site for the Talby extension.',remedy:{label:'Open extension settings',action:'open-extension-settings'}},
  'permission-revoked':{message:'Access to this tab was turned off. Share the tab again to continue.',remedy:{label:'Share this tab',action:'share-tab'}},
  'version-mismatch':{message:'The Talby extension in Chrome is out of date. Reload it so it matches this version of Talby.',remedy:{label:'Reload extension',action:'reload-extension'}},
  'timeout':{message:'Chrome didn’t answer in time. It may be busy or restarting.',remedy:{label:'Try again',action:'retry'}},
  'host-missing':{message:'Talby’s Chrome helper isn’t registered. Repairing it needs one click.',remedy:{label:'Repair Chrome link',action:'repair-host'}},
  'extension-disabled':{message:'The Talby extension is turned off in Chrome.',remedy:{label:'Open Chrome extensions',action:'open-extensions'}},
};
function readiness(snap={},{chromeInstalled=true,probe=null,now=Date.now()}={}){
  const out=(state,message,remedy=null,extra={})=>({state,connectedLabel:state==='ready',message,remedy,verifiedAt:state==='ready'?probe.at:null,...extra});
  if(chromeInstalled===false)return out('needs-chrome','Chrome isn’t installed on this PC. Talby can use it as soon as it is.',{label:'Get Chrome',action:'get-chrome'});
  if(!snap||snap.state==='off'||(!snap.enabled&&!snap.workspace))return out('off','Chrome access is off.',{label:'Turn on Chrome access',action:'enable'});
  if(snap.state==='error')return out('error',String(snap.message||'Chrome access hit a problem.').slice(0,160),{label:'Try again',action:'retry'});
  if(snap.state==='installing'||snap.workspaceStarting)return out('preparing',String(snap.message||'Preparing the Chrome connection…'),null);
  const connected=(snap.connected||0)>0,shared=(snap.shared||[]).length>0||!!snap.workspace;
  if(!connected)return out('waiting-extension','Waiting for the Talby extension in Chrome.',{label:'Open Chrome extensions',action:'open-extensions'});
  if(!shared)return out('waiting-tab','Chrome is linked. Share the tab you want Talby to use.',{label:'Share this tab',action:'share-tab'});
  if(probe&&probe.ok===false){const f=FAIL[probe.reason]||{message:'The last check on this tab failed.',remedy:{label:'Try again',action:'retry'}};return out('probe-failed',f.message,f.remedy,{reason:probe.reason||'unknown'});}
  if(probe&&probe.ok===true&&now-probe.at<=PROBE_FRESH_MS)return out('ready','Chrome is connected. Talby read the shared tab a moment ago.',null);
  return out('untested','Linked, but Talby hasn’t read the shared tab yet.',{label:'Check now',action:'probe'});
}
module.exports={readiness,FAIL,PROBE_FRESH_MS};
