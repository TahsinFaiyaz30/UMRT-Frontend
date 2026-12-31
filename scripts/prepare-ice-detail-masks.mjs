/** Offline artistic reconstruction masks, not measured resolution products.
 * White protects observed detail; black admits simulated icy terrain. The
 * central encounter footprint protects real smooth plains as well as craters.
 */
import sharp from 'sharp';
const W=1024,H=512;
const smooth=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
for(const id of ['pluto','charon']) {
 const base=`public/textures/solar/${id}`;
 const raw=await sharp(base+'.webp').resize(W,H).greyscale().raw().toBuffer();
 const blur=await sharp(raw,{raw:{width:W,height:H,channels:1}}).blur(1.2).greyscale().raw().toBuffer();
 const energy=Buffer.alloc(W*H);
 for(let i=0;i<energy.length;i++)energy[i]=Math.min(255,Math.abs(raw[i]-blur[i])*18);
 const local=await sharp(energy,{raw:{width:W,height:H,channels:1}}).blur(6).greyscale().raw().toBuffer();
 const coverage=await sharp(base+'-coverage.webp').resize(W,H).greyscale().raw().toBuffer();
 if([raw,blur,local,coverage].some(data=>data.length!==W*H))throw new Error(`${id}: invalid grayscale decode`);
 const result=Buffer.alloc(W*H);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++) {
  const i=y*W+x,u=(x+.5)/W,v=(y+.5)/H;
  // The central encounter hemisphere includes real smooth ice plains. Keep
  // it even when local contrast is low: smooth observed ice is not missing data.
  const central=(1-smooth(id==='pluto'?.14:.13,id==='pluto'?.23:.22,Math.abs(u-.50)))*(1-smooth(.62,.72,v));
  const flyby=1-smooth(id==='pluto'?.30:.24,id==='pluto'?.39:.33,Math.abs(u-.5));
  const fine=smooth(16,65,local[i])*flyby;
  const confidence=Math.max(central,fine)*(coverage[i]/255);
  result[i]=Math.round(255*confidence);
 }
 // Mask is display coverage, not an instrument-derived spatial-resolution map.
 const padded=Buffer.alloc((W+32)*H);
 for(let y=0;y<H;y++)for(let x=0;x<W+32;x++)padded[y*(W+32)+x]=result[y*W+(x-16+W)%W];
 const filtered=await sharp(padded,{raw:{width:W+32,height:H,channels:1}}).blur(3).greyscale().raw().toBuffer();
 await sharp(filtered,{raw:{width:W+32,height:H,channels:1}}).extract({left:16,top:0,width:W,height:H}).webp({lossless:true}).toFile(base+'-detail.webp');
 await sharp(result,{raw:{width:W,height:H,channels:1}}).png().toFile(`output/playwright/${id}-detail-mask.png`);
 // Reconstruct fine shading rather than keeping magnified photographic blur
 // beneath it. This supplies only broad source colours in unresolved areas;
 // the original sharp mosaic is still used wherever its mask is white.
 const colors=await sharp(base+'.webp').resize(W,H).removeAlpha().raw().toBuffer();
 const colorPad=Buffer.alloc((W+64)*H*3);
 for(let y=0;y<H;y++)for(let x=0;x<W+64;x++)for(let c=0;c<3;c++)colorPad[(y*(W+64)+x)*3+c]=colors[(y*W+(x-32+W)%W)*3+c];
 const broad=await sharp(colorPad,{raw:{width:W+64,height:H,channels:3}}).blur(7).raw().toBuffer();
 await sharp(broad,{raw:{width:W+64,height:H,channels:3}}).extract({left:32,top:0,width:W,height:H}).webp({quality:97}).toFile(base+'-reconstructed-base.webp');
 // A small photographed ice-texture exemplar supplies natural fine structure
 // to the artistic reconstruction. Reusing it elsewhere does NOT represent
 // that location's observed geography or a measured elevation map.
 const metadata=await sharp(base+'.webp').metadata();
 const patch=await sharp(base+'.webp').extract({left:Math.round(metadata.width*(id==='pluto'?.61:.42)),top:Math.round(metadata.height*.31),width:1024,height:1024}).greyscale().raw().toBuffer();
 const mean=await sharp(patch,{raw:{width:1024,height:1024,channels:1}}).blur(18).greyscale().raw().toBuffer();
 const micro=Buffer.alloc(patch.length);
 for(let y=0;y<1024;y++)for(let x=0;x<1024;x++) {
  const i=y*1024+x,edge=smooth(0,40,Math.min(x,y,1023-x,1023-y));
  micro[i]=Math.max(0,Math.min(255,Math.round(128+(patch[i]-mean[i])*edge*1.7)));
 }
 await sharp(micro,{raw:{width:1024,height:1024,channels:1}}).webp({lossless:true}).toFile(base+'-ice-micro.webp');
 console.log(`${id}: wrote ${W}x${H} terrain-preservation mask`);
}

