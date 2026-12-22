'use strict';
// Preserve vendor headers. Both renderers use local, pinned copies under the same CSP.
const fs = require('node:fs');
const path = require('node:path');
function motion(root) {
  const license = fs.readFileSync(path.join(root,'node_modules/lenis/LICENSE'),'utf8');
  return '/*! Lenis\n'+license+' */\n' + ['gsap/dist/gsap.min.js', 'gsap/dist/ScrollTrigger.min.js', 'lenis/dist/lenis.min.js']
    .map(file => fs.readFileSync(path.join(root, 'node_modules', file), 'utf8')
      .replace(/^\/\/# sourceMappingURL=.*$/gm, ''))
    .join('\n;\n');
}
module.exports = motion;
if (require.main === module) {
  const root = path.join(__dirname, '..');
  fs.writeFileSync(path.join(root, 'src/ui/motion-vendor.js'), motion(root));
}
