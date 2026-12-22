'use strict';
// A picture that Windows reads once and Talby deletes a moment later doesn't need compressing. Turning a large window into a PNG
// takes far longer than writing it down as it is, so the text reader gets a plain bitmap (CAT-A324).
const HEAD=54;
// pixels: 4 bytes each (blue, green, red, alpha), rows from the top, as Electron's toBitmap() gives them on Windows.
function bmp(pixels,{width,height}){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||pixels?.length!==width*height*4)throw new Error('The picture is incomplete.');
  const head=Buffer.alloc(HEAD);
  head.write('BM',0,'latin1');head.writeUInt32LE(HEAD+pixels.length,2);head.writeUInt32LE(HEAD,10);
  head.writeUInt32LE(40,14);head.writeInt32LE(width,18);head.writeInt32LE(-height,22); // a negative height: rows from the top
  head.writeUInt16LE(1,26);head.writeUInt16LE(32,28);head.writeUInt32LE(pixels.length,34);
  return Buffer.concat([head,pixels]);
}
module.exports={bmp};
