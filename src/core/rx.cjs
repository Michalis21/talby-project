'use strict';
// One compiled copy of each pattern. The command parsers build many patterns from shared pieces, and used to compile
// over a hundred of them again for every request. Patterns with g or y remember a position, so those are never shared.
const MAX=600,cache=new Map();
function rx(source,flags=''){
  if(typeof source!=='string'||/[gy]/.test(flags))return new RegExp(source,flags);
  const key=flags+'/'+source,hit=cache.get(key);
  if(hit)return hit;
  const made=new RegExp(source,flags);
  // Some patterns contain words from the request, so the cache is bounded and simply starts again when full.
  if(cache.size>=MAX)cache.clear();
  cache.set(key,made);
  return made;
}
module.exports={rx};
