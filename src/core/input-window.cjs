'use strict';
// Match the original reviewed window after asynchronous preparation and permission checks.
function verifyInputWindow(expected,current){
  // The desktop reader returns at most 180 title characters. The keyboard
  // host returns up to 511. Compare the shared portion without retaining it.
  const changed=expected?.title!=null&&expected.title!==current?.title?.slice(0,180);
  if(changed||!current||['pid','handle','started'].some(k=>!expected?.[k]||expected[k]!==current[k]))
    throw Object.assign(new Error('The active window changed. I stopped before typing.'),{notStarted:true});
}
module.exports={verifyInputWindow};
