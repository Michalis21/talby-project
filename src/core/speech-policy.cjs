'use strict';
function needsLanguageReview(event,preferred=['el','en']){
  if(typeof event.language!=='string')return false; // Legacy/imported typed fixtures have no ASR metadata.
  if(!preferred.includes(event.language))return true;
  const letters=(event.text.match(/\p{L}/gu)||[]).length,arabic=(event.text.match(/[\u0600-\u06ff\u0750-\u077f]/g)||[]).length;
  return ['el','en'].includes(event.language)&&arabic>=3&&arabic>letters/2;
}
module.exports={needsLanguageReview};
