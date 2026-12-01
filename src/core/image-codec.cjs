'use strict';
// PNG/JPEG decoding and encoding through Electron's nativeImage, for images.cjs.
// toBitmap() gives 4 bytes per pixel with premultiplied alpha; createFromBitmap() takes
// the same layout back, so edits round-trip without colour shifts.
function createImageCodec(nativeImage){
  return {
    decode(bytes){
      const img=nativeImage.createFromBuffer(bytes);
      if(img.isEmpty())throw Object.assign(new Error('This picture couldn’t be opened. It may be damaged or in another format.'),{notStarted:true});
      const {width,height}=img.getSize();return {width,height,bitmap:img.toBitmap()};
    },
    encode({width,height,bitmap},format,quality=92){
      const img=nativeImage.createFromBitmap(bitmap,{width,height});
      return format==='jpeg'?img.toJPEG(quality):img.toPNG();
    },
  };
}
module.exports={createImageCodec};
