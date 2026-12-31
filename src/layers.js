/**
 * Source-PNG fitting, in the same logical pixels as rig.project().
 * The long axis of an input stamp runs from top to bottom. Changing the
 * pivot moves its registration; width and scale never touch its RGB values.
 * Import actual transparent part artwork, not an entire dressed portrait.
 */
const traits = {
  crown:['headtop','headend','tophead','headtip','headtopend'],
  head:['head','skull'], neck:['neck','neck1'], waist:['hips','pelvis','spine','chestbottom','waist','hip'],
  chest:['upperchest','chest','spine2','spine02','spine1','spine01','torso'],
  upperArm:['upperarm','arm','humerus','shoulder'], foreArm:['forearm','lowerarm','elbow'], hand:['hand','wrist','palm'],
  upperLeg:['upperleg','upleg','thigh','hip'], lowerLeg:['lowerleg','leg','shin','calf','knee'], foot:['foot','ankle'], toe:['toebase','toe','ball','toes']
};
export const DEFAULT_SLOTS = [
  ['helmet','Helmet','helmet','head','neck',null,'',.57,.98,1.15, .0007],
  ['chest','Chest','chest','neck','waist',null,'',.11,.90,1, .0003],
  ['arm-far','Far arm / glove','gloves','upperArm','foreArm','hand','R',.08,.87,1, -.0010],
  ['arm-near','Near arm / glove','gloves','upperArm','foreArm','hand','L',.08,.87,1, .0008],
  ['leg-far','Far greave','legs','upperLeg','lowerLeg','foot','R',.08,.94,1, -.0009],
  ['leg-near','Near greave','legs','upperLeg','lowerLeg','foot','L',.08,.94,1, -.0001],
  ['boot-far','Far boot','boots','lowerLeg','foot',null,'R',.06,.76,.67, -.0008],
  ['boot-near','Near boot','boots','lowerLeg','foot',null,'L',.06,.76,.67, 0],
].map(([id,label,group,first,middle,last,side,py,ey,sc,bias])=>({id,label,group,first,middle,last,side,py,ey,sc,bias}));

const normalize = s=>String(s||'').toLowerCase().replace(/^.*[|:/]/,'').replace(/^mixamorig\d*/, '').replace(/[^a-z0-9]/g,'');
function canonicalNames(bones){
  return Array.from(bones||[],b=>typeof b==='string'?b:b?.name).filter(Boolean);
}
function resolve(names,kind,side) {
  if(!kind)return '';
  const alt = traits[kind]||[kind];
  const token = side==='L'?'left':'right';
  const sf = side.toLowerCase();
  let best='',max=0;
  for(const raw of names){
    const b=normalize(raw);
    for(let i=0;i<alt.length;i++){
      const k=alt[i], aliases=side?[token+k,k+token,sf+k,k+sf,k+(side==='R'?'far':'near'),(side==='R'?'far':'near')+k]:[k];
      for(const alias of aliases){
        let n=b===alias?100:b.endsWith(alias)?75:0;
        if(n && n-i*.2>max){max=n-i*.2;best=raw;}
      }
    }
  }
  return best;
}
export function autoMap(slot,bones) {
  const d=DEFAULT_SLOTS.find(s=>s.id===slot.id)||slot, ns=canonicalNames(bones);
  let a=resolve(ns,d.first,d.side), b=resolve(ns,d.middle,d.side), c=resolve(ns,d.last,d.side);
  if(d.id==='helmet' && !b)b=resolve(ns,'chest','');
  if(d.id==='chest' && !a)a=resolve(ns,'chest','');
  if((d.id==='helmet'||d.id==='chest') && a===b)b='';
  return {a,b,c};
}
export function createSlots(bones=[]) {
  return DEFAULT_SLOTS.map(d=>({
    id:d.id,label:d.label,group:d.group,...autoMap(d,bones),image:null,enabled:true,
    width:({boots:.68,gloves:.82,legs:.88,chest:.82,helmet:1})[d.group],scale:d.sc,angle:0,offsetX:0,offsetY:0,pivotX:.5,pivotY:d.py,endY:d.ey,
    hinge:.5,depth:0,bias:d.bias, // degree rotation; positive depth adds to sorting; anchor→end coordinates
    // Boots cover the distal shin, not the knee; the ankle is always registered.
    tailAnchor:d.group==='boots'
  }));
}
export const makeSlots=createSlots;
const num=(v,d)=>Number.isFinite(+v)?+v:d;
const pt=(n,project)=>{if(!n)return null;const v=project(n);return v&&Number.isFinite(v.x)&&Number.isFinite(v.y)?v:null};
export function depthFor(s,project) {
  const a=pt(s.a,project), b=pt(s.b,project), c=pt(s.c,project);
  const zz=[a,b,c].filter(Boolean).map(p=>Number.isFinite(p.z)?p.z:0);
  return -(zz.length?zz.reduce((i,j)=>i+j,0)/zz.length:0)+num(s.depth,0)+num(s.bias,0);
}
export const sortLayers=(slots,project)=>[...slots].sort((a,b)=>depthFor(a,project)-depthFor(b,project));
const sourceCache=new WeakMap(), renderCache=new WeakMap();
function canvas(w,h){const cn=document.createElement('canvas');cn.width=w;cn.height=h;return cn;}
function srcPixels(img){
  let p=sourceCache.get(img);
  if(!p){
    const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
    if(!w||!h)return null;
    const c=canvas(w,h),x=c.getContext('2d',{willReadFrequently:true});
    x.drawImage(img,0,0);p={w,h,data:new Uint32Array(x.getImageData(0,0,w,h).data.buffer)};
    sourceCache.set(img,p);
  }
  return p;
}
const hypot=Math.hypot;
const unit=(x,y,f)=>{const n=hypot(x,y);return n>.0001?{x:x/n,y:y/n}:f||{x:0,y:1};};
function rasterTri(dst,dw,dh,ox,oy,p,q,r,im) {
  const ex=q.x-p.x,ey=q.y-p.y,fx=r.x-p.x,fy=r.y-p.y,d=ex*fy-ey*fx;
  if(Math.abs(d)<.0001)return;
  const x0=Math.max(0,Math.floor(Math.min(p.x,q.x,r.x))-ox),x1=Math.min(dw-1,Math.ceil(Math.max(p.x,q.x,r.x))-ox);
  const y0=Math.max(0,Math.floor(Math.min(p.y,q.y,r.y))-oy),y1=Math.min(dh-1,Math.ceil(Math.max(p.y,q.y,r.y))-oy);
  for(let y=y0;y<=y1;y++){
    let dx=ox+x0+.5-p.x,dy=oy+y+.5-p.y;
    let t=(dx*fy-dy*fx)/d, f=(ex*dy-ey*dx)/d;const stepT=fy/d,stepF=-ey/d;
    for(let x=x0;x<=x1;x++,t+=stepT,f+=stepF){
      if(t<-.00001||f<-.00001||t+f>1.00001)continue;
      const u=p.u+t*(q.u-p.u)+f*(r.u-p.u), v=p.v+t*(q.v-p.v)+f*(r.v-p.v);
      const ix=Math.min(im.w-1,Math.max(0,Math.floor(u*im.w))),iy=Math.min(im.h-1,Math.max(0,Math.floor(v*im.h)));
      const color=im.data[iy*im.w+ix];if(color)dst[y*dw+x]=color;
    }
  }
}
/** Project joints in canvas logical-pixel coordinates; z is clip-space depth (smaller toward viewer). */
export function drawLayer(ctx,s,project){
  if(!s||s.enabled===false||!s.image)return false;
  const A=pt(s.a,project),B=pt(s.b,project),C=pt(s.c,project);
  if(!A||!B)return false;
  const im=srcPixels(s.image);if(!im)return false;
  const sc=Math.max(.02,num(s.scale,1)),pw=Math.max(.02,num(s.width,1)),px=num(s.pivotX,.5),py=num(s.pivotY,0);
  const ey=Math.max(py+.05,num(s.endY,.90)),span=ey-py;
  const dx=B.x-A.x,dy=B.y-A.y,dx2=C?C.x-B.x:0,dy2=C?C.y-B.y:0,
    v=unit(dx,dy),w=C?unit(dx2,dy2,v):v, l1=hypot(dx,dy),l2=C?hypot(dx2,dy2):0;
  if(l1+l2<.05)return false;
  const start=s.tailAnchor?{x:B.x-dx*sc,y:B.y-dy*sc}:A;
  const baseWidth=(l1+l2)*sc*im.w/(im.h*span)*pw;
  const ox=num(s.offsetX,0),oy=num(s.offsetY,0),ang=num(s.angle,0)*Math.PI/180;
  const co=Math.cos(ang),si=Math.sin(ang);
  const hinge=py+Math.min(.92,Math.max(.08,num(s.hinge,.5)))*span;
  const row=(t)=>{
    let x,y,n=v;
    if(!C){const h=(t-py)/span; x=dx*h*sc;y=dy*h*sc;}
    else if(t<=hinge){const h=(t-py)/(hinge-py);x=dx*h*sc;y=dy*h*sc;n=v;}
    else{const h=(t-hinge)/(ey-hinge);x=(dx+dx2*h)*sc;y=(dy+dy2*h)*sc;n=w;}
    // Blend strip normals around the hinge. Keep the seam joined and prevent
    // bevel spikes even when the wrist folds back strongly toward the shoulder.
    if(C){const h=(t-hinge)/(.18*span);if(Math.abs(h)<1){
      const f=(h+1)/2; n=unit(v.x*(1-f)+w.x*f,v.y*(1-f)+w.y*f,h<0?v:w);
    }}
    return [0,1].map(u=>{
      const d=(u-px)*baseWidth,sx=x+n.y*d,sy=y-n.x*d;
      return {x:start.x+ox+sx*co-sy*si,y:start.y+oy+sx*si+sy*co,u,v:t};
    });
  };
  const ts=C?[0,Math.max(0,hinge-.15*span),hinge,Math.min(1,hinge+.15*span),1]:[0,1];
  const rows=Array.from(new Set(ts)).filter(t=>t>=0&&t<=1).sort((a,b)=>a-b).map(row);
  const all=rows.flat(),x0=Math.max(0,Math.floor(Math.min(...all.map(p=>p.x)))),x1=Math.min(ctx.canvas.width,Math.ceil(Math.max(...all.map(p=>p.x)))),
    y0=Math.max(0,Math.floor(Math.min(...all.map(p=>p.y)))),y1=Math.min(ctx.canvas.height,Math.ceil(Math.max(...all.map(p=>p.y))));
  const dw=x1-x0,dh=y1-y0;if(dw<=0||dh<=0)return false;
  let r=renderCache.get(s);
  // Reuse a grow-only working raster; only the active dirty rectangle is drawn.
  if(!r||r.w<dw||r.h<dh){
    const ww=Math.ceil(dw/16)*16,hh=Math.ceil(dh/16)*16,cv=canvas(ww,hh),cx=cv.getContext('2d'),buf=cx.createImageData(ww,hh);
    r={w:ww,h:hh,cv,cx,buf,ints:new Uint32Array(buf.data.buffer)};renderCache.set(s,r);
  }
  r.ints.fill(0);
  for(let i=1;i<rows.length;i++){
    const [aa,bb]=rows[i-1],[cc,dd]=rows[i];
    rasterTri(r.ints,r.w,dh,x0,y0,aa,bb,cc,im);rasterTri(r.ints,r.w,dh,x0,y0,cc,bb,dd,im);
  }
  r.cx.putImageData(r.buf,0,0,0,0,dw,dh);ctx.save();ctx.imageSmoothingEnabled=false;
  ctx.drawImage(r.cv,0,0,dw,dh,x0,y0,dw,dh);ctx.restore();return true;
}
// Original four-material demonstration armor, drawn on a native pixel grid.
// No external game source or artwork is embedded in the example.
const palettes={
  helmet:['#142230','#254052','#356979','#50afa6','#b3f2ce','#bb7440','#f4c37a'],
  chest:['#172633','#2a4556','#396d78','#53aba5','#afe4cf','#99532c','#eeb569'],
  gloves:['#1c2732','#334355','#566578','#547c86','#9bc1c4','#c57b3e','#ffc879'],
  legs:['#182734','#25394b','#3a5969','#467c82','#94c2b3','#a26333','#e8b576'],
  boots:['#1c2631','#2e3b49','#495467','#607489','#a1bbc0','#92572e','#dfab67']
};
export function demoImage(id){
  const type=DEFAULT_SLOTS.find(x=>x.id===id)?.group||'chest';
  const [w,h]=({helmet:[30,25],chest:[30,31],gloves:[13,29],legs:[12,30],boots:[15,13]})[type];
  const cv=canvas(w,h),x=cv.getContext('2d'),p=palettes[type], far=id.endsWith('far');
  const rect=(u,v,a,b,col)=>{x.fillStyle=p[col];x.fillRect(u,v,a,b);};
  function poly(points,col){ // center-sampled polygon, no translucent edges
    for(let y=0;y<h;y++)for(let k=0;k<w;k++){let inside=false;
      for(let j=0,f=points.length-1;j<points.length;f=j++){
        const [ax,ay]=points[j],[bx,by]=points[f];
        if((ay>y+.5)!==(by>y+.5)&&(k+.5)<(bx-ax)*(y+.5-ay)/(by-ay)+ax)inside=!inside;
      }if(inside)rect(k,y,1,1,col);
    }
  }
  switch(type){
    case 'helmet':
      poly([[1,11],[4,5],[11,2],[16,1],[24,4],[28,10],[29,18],[26,22],[21,22],[19,24],[15,23],[13,20],[5,21],[2,18]],0);
      poly([[3,11],[6,6],[12,3],[19,3],[25,6],[27,11],[23,13],[6,14]],2);
      poly([[4,11],[9,5],[17,3],[20,4],[14,5],[12,10]],3);
      rect(11,5,6,1,4);rect(5,11,20,2,5);rect(7,11,13,1,6);
      poly([[4,15],[24,13],[26,14],[25,17],[14,18],[12,17],[5,18]],1);
      rect(8,15,11,1,4);rect(19,14,5,1,3);rect(23,18,3,3,2);rect(3,16,2,2,3);break;
    case 'chest':
      poly([[2,3],[8,1],[12,3],[17,3],[21,1],[27,4],[29,9],[25,12],[23,24],[19,29],[12,31],[6,27],[4,15],[1,9]],0);
      poly([[3,5],[8,3],[13,6],[16,6],[21,3],[26,6],[27,10],[21,12],[18,22],[13,24],[7,21],[6,12]],2);
      poly([[4,6],[8,4],[12,7],[18,7],[18,10],[9,12],[6,10]],3);rect(7,6,4,1,4);
      poly([[8,14],[13,15],[22,12],[21,16],[13,19],[8,17]],1);
      poly([[8,20],[13,22],[22,17],[21,20],[15,25],[10,25]],3);
      rect(13,10,3,5,5);rect(13,10,3,2,6);rect(9,26,10,2,5);rect(11,26,4,1,6);break;
    case 'gloves':
      poly([[2,1],[8,0],[12,4],[11,10],[9,14],[11,18],[12,24],[8,28],[3,28],[1,24],[2,18],[4,14],[1,10]],0);
      poly([[2,5],[4,2],[8,2],[10,5],[10,8],[6,11],[2,9]],2);rect(3,4,5,1,4);rect(3,7,6,2,3);
      rect(4,12,4,4,1);rect(3,16,6,2,5);rect(4,16,4,1,6);
      poly([[4,19],[9,18],[10,23],[7,26],[3,25]],2);rect(4,20,4,1,4);rect(3,23,6,1,1);break;
    case 'legs':
      poly([[2,0],[10,1],[11,9],[8,15],[10,19],[9,29],[3,30],[1,21],[3,15],[1,9]],0);
      poly([[3,2],[8,2],[10,6],[8,11],[4,14],[3,9]],2);rect(3,3,4,1,4);rect(4,8,4,2,3);
      rect(3,15,6,4,1);rect(4,15,4,2,5);rect(4,15,3,1,6);
      poly([[3,20],[8,18],[8,26],[6,28],[3,26]],2);rect(4,21,2,4,3);break;
    case 'boots':
      poly([[3,0],[10,0],[11,6],[14,7],[15,11],[12,13],[2,13],[0,10],[1,6]],0);
      poly([[4,1],[9,1],[10,6],[13,8],[13,10],[5,10],[2,9]],2);
      rect(4,2,6,2,5);rect(4,2,4,1,6);rect(3,5,5,1,3);rect(7,8,5,1,4);rect(2,11,11,1,1);break;
  }
  if(far){x.globalCompositeOperation='source-atop';x.fillStyle='rgba(19,29,53,0.20)';x.fillRect(0,0,w,h);x.globalCompositeOperation='source-over';}
  return cv;
}
export function demoParts(slots){for(const s of slots)s.image=demoImage(s.id);return slots;}
