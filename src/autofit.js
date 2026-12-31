/**
 * Worn-reference registration for one supplied orthographic view and neutral
 * skeletal pose. This is a constrained 2D reconstruction, not skinning a
 * generated 3D asset from a single picture. Recalibrate if the view changes.
 */
import {drawLayer,depthFor} from './layers.js';

const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const context=c=>c.getContext('2d',{willReadFrequently:true});
const rgba=c=>context(c).getImageData(0,0,c.width,c.height);
const dim=im=>[im.naturalWidth||im.width,im.naturalHeight||im.height];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const xy=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?{x:p.x,y:p.y,z:Number.isFinite(p.z)?p.z:0}:null;
function joints(slot,project){return [slot.a,slot.b,slot.c].map(n=>n?xy(project(n)):null);}
function bbox(data,w,h,threshold=0) {
  let l=w,t=h,r=-1,b=-1;
  for(let y=0,i=3;y<h;y++)for(let x=0;x<w;x++,i+=4)if(data[i]>threshold){
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  return r<l?null:{x:l,y:t,w:r-l+1,h:b-t+1};
}
function fittedBox(arr,w,h){
  const ps=arr.flat().filter(Boolean),minX=Math.min(...ps.map(p=>p.x)),maxX=Math.max(...ps.map(p=>p.x)),
    minY=Math.min(...ps.map(p=>p.y)),maxY=Math.max(...ps.map(p=>p.y)),hh=maxY-minY;
  return {x:Math.round(clamp(minX-.09*hh,0,w)),y:Math.round(clamp(minY-.09*hh,0,h)),w:Math.round(clamp(maxX-minX+.18*hh,1,w)),h:Math.round(clamp(hh*1.15,1,h))};
}
function segment(p,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,ss=dx*dx+dy*dy,t=ss>1e-8?((p.x-a.x)*dx+(p.y-a.y)*dy)/ss:0;
  const q=clamp(t,0,1);
  return {t,s:Math.sqrt(ss),d:Math.hypot(p.x-a.x-q*dx,p.y-a.y-q*dy)};
}
function shapeCost(p,rr,slot,height){
  const [a,b,c]=rr;if(!a||!b)return Infinity;
  if(slot.group==='helmet')return segment(p,{x:a.x,y:a.y-.08*height},{x:b.x,y:b.y-.015*height}).d/(.19*height)+Math.max(0,(p.y-b.y+.015*height)/(.04*height))*1.6;
  if(slot.group==='boots'){
    const d=p.y-b.y;return Math.hypot(p.x-b.x,d+.035*height)/(.12*height)+(d<-.115*height?2:0);
  }
  const ab=segment(p,a,b),bc=c?segment(p,b,c):null;
  const width=slot.group==='chest'?.115:slot.group==='legs'?.072:.063;
  const off=Math.min(ab.d,bc?.d??Infinity)/(width*height);
  return off + (slot.group==='chest'&&ab.t<-.06?.55:0)+(slot.group==='legs'&&c&&p.y>c.y-.085*height?1.2:0);
}
function imagePalette(data){
  const hits=new Map();
  for(let i=0;i<data.length;i+=4)if(data[i+3]>120){
    const k=((data[i]>>3)<<10)|((data[i+1]>>3)<<5)|(data[i+2]>>3);
    const v=hits.get(k)||[0,0,0,0];v[0]+=data[i];v[1]+=data[i+1];v[2]+=data[i+2];v[3]++;hits.set(k,v);
  }
  return [...hits.values()].sort((a,b)=>b[3]-a[3]).slice(0,96).map(([r,g,b,n])=>[r/n,g/n,b/n]);
}
function colorCost(palette,r,g,b){
  if(!palette.length)return 0.5;
  let min=Infinity;for(const [u,v,w]of palette){const d=(r-u)**2+(g-v)**2+(b-w)**2;min=Math.min(min,d);if(!min)break;}
  return Math.sqrt(min)/100;
}
function donorInfo(slot,width,height,project){
  const c=canvas(width,height),cx=context(c);
  if(slot.image)drawLayer(cx,{...slot,enabled:true},project);
  const p=cx.getImageData(0,0,width,height),src=slot.image,srcPal=src?(()=>{
    const [w,h]=dim(src),s=canvas(Math.min(256,w),Math.min(256,h)),sc=context(s);sc.imageSmoothingEnabled=false;sc.drawImage(src,0,0,s.width,s.height);return imagePalette(sc.getImageData(0,0,s.width,s.height).data);
  })():[];
  // Cheap chamfer distance from donor footprint. Donor pixels are evidence,
  // not a replacement for visible reference artwork.
  const dist=new Float32Array(width*height);const inf=width+height;
  for(let i=0;i<dist.length;i++)dist[i]=p.data[i*4+3]>100?0:inf;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=y*width+x;let d=dist[i];
    if(x)d=Math.min(d,dist[i-1]+1);if(y)d=Math.min(d,dist[i-width]+1);if(x&&y)d=Math.min(d,dist[i-width-1]+1.414);if(y&&x<width-1)d=Math.min(d,dist[i-width+1]+1.414);dist[i]=d;
  }
  for(let y=height-1;y>=0;y--)for(let x=width-1;x>=0;x--){const i=y*width+x;let d=dist[i];
    if(x<width-1)d=Math.min(d,dist[i+1]+1);if(y<height-1)d=Math.min(d,dist[i+width]+1);if(x<width-1&&y<height-1)d=Math.min(d,dist[i+width+1]+1.414);if(x&&y<height-1)d=Math.min(d,dist[i+width-1]+1.414);dist[i]=d;
  }
  return {pixels:p.data,dist,palette:srcPal};
}
/**
 * Returns an immutable calibration snapshot. Inputs:
 * - image: cropped/uncropped RGBA worn reference (single complete character)
 * - slots: each with a,b,c and original image; use createSlots and map joints first
 * - project(name): the neutral animation sample in the chosen render view
 * - width,height: target atlas cell; baseImage optional (transparent rig render)
 * - alignment optional {scale,offsetX,offsetY}, relative to auto fit;
 *   offset in target pixels; 1.0 scale means auto fit.
 * No caller slot images or settings are modified.
 */
export function calibrateWornReference({image,slots,project,width,height,baseImage,alignment={}}){
  if(!image||!Array.isArray(slots)||typeof project!=='function')throw Error('A worn reference, mapped slots, and neutral rig pose are required.');
  width=Math.trunc(width);height=Math.trunc(height);
  if(width<32||height<32||width>1024||height>1024)throw Error('Choose a calibration cell between 32 and 1024 pixels per side.');
  const [iw,ih]=dim(image);
  if(!iw||!ih||iw*ih>40e6)throw Error('Choose a valid reference image below 40 megapixels.');
  const src=canvas(iw,ih),cx=context(src);cx.drawImage(image,0,0);
  const pr=cx.getImageData(0,0,iw,ih),R=bbox(pr.data,iw,ih,8);
  if(!R)throw Error('The worn reference has no opaque subject.');
  let hasTransparent=false;for(let i=3;i<pr.data.length;i+=4)if(pr.data[i]<12){hasTransparent=true;break;}
  if(R.w*R.h>iw*ih*.97&&!hasTransparent)throw Error('A transparent single-character PNG is required: crop the subject and remove the background.');
  const js=slots.map(s=>joints(s,project));
  const mapped=slots.map((s,i)=>!!(js[i][0]&&js[i][1]));
  if(mapped.filter(Boolean).length!==slots.length)throw Error('Map Start and End joints for all eight pieces first.');
  let dst=baseImage?bbox(rgba(baseImage).data,baseImage.width,baseImage.height,8):null;
  dst=dst||fittedBox(js,width,height);
  // Uniform height fit: preserve silhouette and source aspect ratio. Never
  // stretch equipment to force the reference's body proportions onto the rig.
  const sc=dst.h/R.h*clamp(Number(alignment.scale)||1,.2,4),
    tw=Math.round(R.w*sc),th=Math.round(R.h*sc),
    tx=Math.round(dst.x+(dst.w-tw)/2+(Number(alignment.offsetX)||0)),
    ty=Math.round(dst.y+dst.h-th+(Number(alignment.offsetY)||0));
  if(tx<0||ty<0||tx+tw>width||ty+th>height)throw Error('Reference does not fit the frame. Reduce scale or adjust position.');
  const ref=canvas(width,height),rx=context(ref);rx.imageSmoothingEnabled=false;rx.drawImage(src,R.x,R.y,R.w,R.h,tx,ty,tw,th);
  const data=rx.getImageData(0,0,width,height).data;
  const ds=slots.map(s=>donorInfo(s,width,height,project)),depths=slots.map(s=>depthFor(s,project));
  const minDepth=Math.min(...depths);
  const n=width*height,m=slots.length,labels=new Int16Array(n).fill(-1),confidence=new Float32Array(n);
  const costs=new Float32Array(n*m);let visible=0,uncertain=0;
  const caches=slots.map(()=>new Map());
  for(let i=0;i<n;i++){
    const z=i*4;if(!data[z+3])continue;visible++;
    const p={x:i%width+.5,y:Math.floor(i/width)+.5};let first=Infinity,second=Infinity,best=-1;
    const r=data[z],g=data[z+1],b=data[z+2],colorKey=((r>>4)<<8)|((g>>4)<<4)|(b>>4);
    for(let k=0;k<m;k++){
      const dd=ds[k];let c=caches[k].get(colorKey);
      if(c===undefined){c=colorCost(dd.palette,r,g,b);caches[k].set(colorKey,c);}
      const d=shapeCost(p,js[k],slots[k],Math.max(32,th));
      const footprint=dd.dist[i]/Math.max(6,th*.075),a=dd.pixels[z+3]/255;
      // Depth only disambiguates overlapping fitted donor footprints.
      const nearer=depths[k]-minDepth;
      const score=d+Math.min(footprint,2.7)*.37+c*.45-a*.32-nearer*.19;
      costs[i*m+k]=score;
      if(score<first){second=first;first=score;best=k;}else second=Math.min(second,score);
    }
    labels[i]=best;confidence[i]=second-first;
    if(second-first<.16)uncertain++;
  }
  // Smooth ambiguous isolated labels without blurring or recoloring a single
  // actual visible pixel. Use the original cost as a tether to its joint.
  for(let pass=0;pass<2;pass++){
    const before=labels.slice();for(let i=0;i<n;i++)if(before[i]>=0&&confidence[i]<.42){
      const x=i%width,y=Math.floor(i/width),neigh=[x>0?i-1:-1,x<width-1?i+1:-1,y>0?i-width:-1,y<height-1?i+width:-1].filter(t=>t>=0&&before[t]>=0);
      let first=Infinity,best=before[i];
      for(let k=0;k<m;k++){const c=costs[i*m+k]+neigh.filter(t=>before[t]!==k).length*.14;if(c<first){first=c;best=k;}}
      labels[i]=best;
    }
  }
  const out=slots.map(s=>({id:s.id,c:canvas(width,height),visible:0,hidden:0}));const buffers=out.map(l=>context(l.c).createImageData(width,height));
  for(let i=0;i<n;i++){
    const k=labels[i];if(k<0)continue;const z=i*4,buf=buffers[k].data;
    buf.set(data.subarray(z,z+4),z);out[k].visible++;
    // Preserve hidden artwork only beneath a fully opaque, actually nearer
    // worn pixel. Never stamp donor art into blank background or over the
    // visible reference. At neutral it cannot become newly visible.
    if(data[z+3]===255)for(let g=0;g<m;g++){
      if(g!==k&&depths[g]<depths[k]&&ds[g].pixels[z+3]>0&&ds[g].dist[i]===0){
        buffers[g].data.set(ds[g].pixels.subarray(z,z+4),z);out[g].hidden++;
      }
    }
  }
  const layers={};for(let k=0;k<m;k++){
    const o=out[k];context(o.c).putImageData(buffers[k],0,0);
    const bb=bbox(buffers[k].data,width,height);if(bb){
      const cut=canvas(bb.w,bb.h);context(cut).drawImage(o.c,bb.x,bb.y,bb.w,bb.h,0,0,bb.w,bb.h);
      layers[o.id]={id:o.id,group:slots[k].group,image:cut,x:bb.x,y:bb.y,w:bb.w,h:bb.h,rest:js[k],visible:o.visible,hidden:o.hidden,restDepth:depths[k]};
    }
  }
  const report={
    method:'worn-reference segmented joint registration',view:'one fitted view; mirrored output is a reflection',
    sourceBounds:R,registeredBounds:{x:tx,y:ty,w:tw,h:th},visiblePixels:visible,
    ambiguousPixels:uncertain,confidence:Math.round((1-uncertain/Math.max(1,visible))*100),
    slots:out.map(o=>({id:o.id,visible:o.visible,hiddenDonor:o.hidden})),
    warnings:['Single-view reconstruction cannot recover true hidden/back/side surfaces.','Separated donor art fills only occluded regions where it fits the neutral pose; other newly exposed pixels need artistic repair.','Approximate bone segmentation may assign visible skin to a wearable mask; inspect independent equipment removal.'],
  };
  if(report.confidence<75)report.warnings.push('Many ambiguous pixels: inspect segment boundaries and donor placement before exporting.');
  if(out.some(o=>!o.visible))report.warnings.push('Some pieces have no assigned visible art; review joint mapping and reference orientation.');
  return {version:2,layers,normalized:ref,width,height,report,alignment:{scale:sc,offsetX:tx,offsetY:ty},labels};
}

const warpCache=new WeakMap();
function warpBasis(x,y,a,b,p,q,sideScale) {
  const dx=b.x-a.x,dy=b.y-a.y,ss=dx*dx+dy*dy,len=Math.sqrt(ss);
  if(len<1e-4)return {x:p.x+x-a.x,y:p.y+y-a.y};
  const u=((x-a.x)*dx+(y-a.y)*dy)/ss,v=((x-a.x)*dy-(y-a.y)*dx)/len;
  const nx=q.x-p.x,ny=q.y-p.y,n=Math.hypot(nx,ny);
  return {x:p.x+u*nx+(n>1e-5?ny/n:dy/len)*v*sideScale,
    y:p.y+u*ny-(n>1e-5?nx/n:dx/len)*v*sideScale};
}
function warpPoint(x,y,rest,current,sideScale,group) {
  const [a,b,c]=rest,[p,q,r]=current;
  if(!a||!b||!p||!q)return {x,y};
  if(!c||!r){
    // Helmet and boots are hard shells. Anchor to the neck/ankle, preserve
    // actual art size, and rotate with the local joint direction. Torso has
    // limited longitudinal squash to avoid collapsing into a line.
    const vx=p.x-q.x,vy=p.y-q.y,vlen=Math.hypot(vx,vy),rlen=Math.hypot(a.x-b.x,a.y-b.y);
    const extent=rlen*sideScale*(group==='chest'?clamp(vlen/Math.max(.01,rlen*sideScale),.78,1.24):1);
    const end=vlen>1e-4?{x:q.x+vx/vlen*extent,y:q.y+vy/vlen*extent}:p;
    return warpBasis(x,y,b,a,q,end,sideScale);
  }
  const f=warpBasis(x,y,a,b,p,q,sideScale);
  const g=warpBasis(x,y,b,c,q,r,sideScale);
  const s=segment({x,y},a,b),t=segment({x,y},b,c);
  const band=Math.max(1,(s.s+t.s)*.13);
  // A continuous blend near the joint; weights partition unity.
  const k=clamp(.5+(s.d-t.d)/band*.5,0,1),w=k*k*(3-2*k);
  return {x:f.x*(1-w)+g.x*w,y:f.y*(1-w)+g.y*w};
}
function raster(out,stride,ww,hh,left,top,src,sw,sh,a,b,c){
  const ex=b.x-a.x,ey=b.y-a.y,fx=c.x-a.x,fy=c.y-a.y,d=ex*fy-ey*fx;
  if(Math.abs(d)<1e-4)return;
  const x0=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))-left),x1=Math.min(ww-1,Math.ceil(Math.max(a.x,b.x,c.x))-left),
    y0=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))-top),y1=Math.min(hh-1,Math.ceil(Math.max(a.y,b.y,c.y))-top);
  for(let y=y0;y<=y1;y++){
    let dx=x0+left+.5-a.x,dy=y+top+.5-a.y,s=(dx*fy-dy*fx)/d,t=(ex*dy-ey*dx)/d;
    const ss=fy/d,ts=-ey/d;
    for(let x=x0;x<=x1;x++,s+=ss,t+=ts){
      if(s<-.00001||t<-.00001||s+t>1.00001)continue;
      const u=clamp(Math.floor(a.u+(b.u-a.u)*s+(c.u-a.u)*t),0,sw-1),v=clamp(Math.floor(a.v+(b.v-a.v)*s+(c.v-a.v)*t),0,sh-1);
      const color=src[v*sw+u];if(color>>>24)out[y*stride+x]=color;
    }
  }
}
/** Paint an individual registered part. Works with the same project callback
 * as drawLayer, including mirrored caller canvas transforms. */
export function drawCalibratedLayer(ctx,slot,project,calibration){
  if(!slot?.enabled)return false;
  const l=calibration?.layers[slot.id];if(!l)return false;
  const current=joints(slot,project),rest=l.rest;
  if(!current[0]||!current[1])return false;
  if(rest.every((p,i)=>!p||current[i]&&(Math.abs(p.x-current[i].x)+Math.abs(p.y-current[i].y)<1e-5))){
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(l.image,l.x,l.y);ctx.restore();return true;
  }
  let w=warpCache.get(l);
  if(!w){
    const p=rgba(l.image),s=new Uint32Array(p.data.buffer),xs=Math.max(1,Math.ceil(l.w/6)),ys=Math.max(1,Math.ceil(l.h/6)),grid=[];
    for(let j=0;j<=ys;j++)for(let i=0;i<=xs;i++)grid.push({u:i*l.w/xs,v:j*l.h/ys});
    w={s,xs,ys,grid};warpCache.set(l,w);
  }
  const vertices=w.grid.map(({u,v})=>({...warpPoint(u+l.x,v+l.y,rest,current,ctx.canvas.width/calibration.width,l.group),u,v}));
  const minX=Math.max(0,Math.floor(Math.min(...vertices.map(p=>p.x)))),maxX=Math.min(ctx.canvas.width,Math.ceil(Math.max(...vertices.map(p=>p.x)))),
    minY=Math.max(0,Math.floor(Math.min(...vertices.map(p=>p.y)))),maxY=Math.min(ctx.canvas.height,Math.ceil(Math.max(...vertices.map(p=>p.y))));
  const dw=maxX-minX,dh=maxY-minY;if(dw<=0||dh<=0)return false;
  if(!w.surface||w.surface.width<dw||w.surface.height<dh){
    w.surface=canvas(Math.ceil(dw/16)*16,Math.ceil(dh/16)*16);w.ctx=context(w.surface);
    w.buffer=w.ctx.createImageData(w.surface.width,w.surface.height);w.out=new Uint32Array(w.buffer.data.buffer);
  }
  w.out.fill(0);
  const stride=w.xs+1,paint=(a,b,c)=>raster(w.out,w.surface.width,dw,dh,minX,minY,w.s,l.w,l.h,vertices[a],vertices[b],vertices[c]);
  for(let j=0;j<w.ys;j++)for(let i=0;i<w.xs;i++){
    const a=j*stride+i,b=a+1,c=a+stride,d=c+1;paint(a,b,c);paint(c,b,d);
  }
  w.ctx.putImageData(w.buffer,0,0,0,0,dw,dh);ctx.save();ctx.imageSmoothingEnabled=false;
  ctx.drawImage(w.surface,0,0,dw,dh,minX,minY,dw,dh);ctx.restore();return true;
}
export function drawCalibratedOutfit(ctx,slots,project,calibration){
  const sorted=[...slots].sort((a,b)=>depthFor(a,project)-depthFor(b,project));
  let drawn=0;for(const slot of sorted)if(drawCalibratedLayer(ctx,slot,project,calibration))drawn++;return drawn;
}
