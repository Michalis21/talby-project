'use strict';
// Match the original reviewed window after asynchronous preparation and permission checks.
function verifyInputWindow(expected,current){
  if(!current||['pid','handle','started'].some(k=>!expected?.[k]||expected[k]!==current[k]))
    throw Object.assign(new Error('The active window changed. I stopped before typing.'),{notStarted:true});
}
module.exports={verifyInputWindow};
