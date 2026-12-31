import JSZip from 'jszip';
import {RigEngine} from './rig.js';
import {createSlots,demoParts,drawLayer,depthFor} from './layers.js';
import {calibrateWornReference,drawCalibratedLayer,drawCalibratedOutfit} from './autofit.js';

const $=id=>document.getElementById(id), preview=$('preview'), ctx=preview.getContext('2d'), baseCanvas=document.createElement('canvas');
baseCanvas.width=baseCanvas.height=288;
const engine=new RigEngine(baseCanvas);
const actions=['idle','walk','run','jump','attack'];
let slots=[], selected=0, current='idle', facing=1, playing=true, elapsed=0, last=performance.now(), busy=false, mapping={}, referenceURL=null, rigName='Studio sample',referenceImage=null,calibration=null;
const project=name=>name?engine.project(name):null;
function selectedClip(){return engine.clips.find(x=>x.name===current);}
function notice(text){$('warning').textContent=text;}
function resetMapping(){
 mapping={};
 for(const a of actions){const c=engine.clips.find(x=>x.name.toLowerCase()===a) || engine.clips.find(x=>x.name.toLowerCase().includes(a));mapping[a]=engine.preferredClips?.[a]||c?.name||'';}
 current=engine.defaultClip||mapping.idle||engine.clips[0]?.name||'';
 elapsed=0;refreshClips();refreshMapping();
}
function selectClip(name){if(!name)return;current=name;elapsed=0;refreshClips();}
function refreshClips(){
 $('clips').replaceChildren(...actions.map(a=>{const b=document.createElement('button');b.textContent=a;b.disabled=!mapping[a];b.title=mapping[a]||'No authored clip mapped';b.className=mapping[a]===current?'selected':'';b.onclick=()=>selectClip(mapping[a]);return b;}));
 const extra=$('extraClip');extra.replaceChildren(...engine.clips.map(c=>new Option(c.name,c.name)));extra.value=current;extra.onchange=()=>selectClip(extra.value);$('extraClipLabel').hidden=engine.clips.length<=5;
}
function refreshMapping(){
 $('mapping').replaceChildren(...actions.map(a=>{const row=document.createElement('div');row.className='mapping-row';const lab=document.createElement('span');lab.textContent=a;const sel=document.createElement('select');sel.append(new Option('Not mapped',''));for(const c of engine.clips)sel.append(new Option(c.name,c.name));sel.value=mapping[a];sel.onchange=()=>{mapping[a]=sel.value;refreshClips();};row.append(lab,sel);return row;}));
}
function canvasOf(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function thumbnail(s){
 const c=canvasOf(36,36);c.className='thumb';const cctx=c.getContext('2d');cctx.imageSmoothingEnabled=false;
 if(s.image){const w=s.image.width,h=s.image.height,z=Math.min(34/w,34/h);cctx.drawImage(s.image,(36-w*z)/2,(36-h*z)/2,w*z,h*z);}
 return c;
}
function refreshSlots(){
 $('slots').replaceChildren(...slots.map((s,i)=>{const row=document.createElement('div');row.className='slot'+(selected===i?' active':'');row.tabIndex=0;row.setAttribute('role','button');const label=document.createElement('div');let b=document.createElement('b');b.textContent=s.label;let small=document.createElement('small');small.textContent=s.image?(s.a||'Map bone'):'No art';label.append(b,small);let check=document.createElement('input');check.type='checkbox';check.checked=s.enabled;check.title='Toggle '+s.label;check.onclick=e=>e.stopPropagation();check.onchange=()=>s.enabled=check.checked;const choose=()=>{selected=i;refreshSlots();refreshInspector();};row.onclick=choose;row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose();}};row.append(thumbnail(s),label,check);return row;}));
}
function loadImage(file){return createImageBitmap(file);}
function invalidateFit(reason='Fit inputs changed. Auto-fit again.'){calibration=null;$('fitReport').textContent=reason;$('fitReport').dataset.state='warning';updateAutoFit();}
function updateAutoFit(){$('autofit').disabled=busy||!referenceImage||slots.length!==8||slots.some(s=>!s.image||!s.a||!s.b);}
async function setPart(index,file){try{if(!file)return;(slots[index].image?.close)?.call(slots[index].image);slots[index].image=await loadImage(file);slots[index].sourceName=file.name;slots[index].enabled=true;invalidateFit();refreshSlots();refreshInspector();notice('Loaded '+file.name);}catch(e){notice('Could not read '+file?.name+': '+e.message);}}
function refreshInspector(){
 const wrap=$('inspect');wrap.replaceChildren();const s=slots[selected];if(!s)return;
 const title=document.createElement('div');title.className='fit-name';title.textContent=s.label;wrap.append(title);
 const upload=document.createElement('label');upload.className='upload';upload.textContent=s.sourceName||'Replace layer image';const file=document.createElement('input');file.type='file';file.accept='image/png,image/webp';file.onchange=()=>setPart(selected,file.files[0]);upload.append(file);wrap.append(upload);
 for(const [k,label] of [['a','Start joint'],['b','Mid / end joint'],['c','End joint (optional)']]){
 const l=document.createElement('label');l.textContent=label;const select=document.createElement('select');select.append(new Option('None',''));engine.bones.forEach(n=>select.append(new Option(n,n)));select.value=s[k]||'';select.onchange=()=>{s[k]=select.value;invalidateFit();refreshSlots();};l.append(select);wrap.append(l);
 }
 const grid=document.createElement('div');grid.className='fit-grid';
 for(const [k,label,min,max,step] of [['scale','Length',.05,4,.05],['width','Width',.05,4,.05],['pivotX','Pivot X',0,1,.05],['pivotY','Pivot Y',0,1,.05],['endY','End Y',0,1,.05],['hinge','Bend Y',.05,.95,.05],['offsetX','Offset X px',-300,300,1],['offsetY','Offset Y px',-300,300,1],['angle','Rotation °',-360,360,1],['depth','Depth bias',-100,100,.1]]){
 let l=document.createElement('label');l.textContent=label;let n=document.createElement('input');n.type='number';n.min=min;n.max=max;n.step=step;n.value=s[k]??0;n.oninput=()=>{const v=Number(n.value);if(n.value!==''&&Number.isFinite(v)){s[k]=Math.min(max,Math.max(min,v));invalidateFit();}};l.append(n);grid.append(l);
 }wrap.append(grid);
 let remove=document.createElement('button');remove.className='secondary wide';remove.textContent='Clear this layer';remove.onclick=()=>{(s.image?.close)?.call(s.image);s.image=null;s.sourceName='';invalidateFit();refreshSlots();refreshInspector();};wrap.append(remove);
}
function configureView(){
 const size=Number($('size').value); if(preview.width!==size){const ratio=size/preview.width;preview.width=preview.height=size;baseCanvas.width=baseCanvas.height=size;for(const s of slots){s.offsetX*=ratio;s.offsetY*=ratio;}}
 engine.setView({yaw:Number($('yaw').value),scale:Number($('zoom').value)});if(calibration)invalidateFit('View or cell size changed. Refit to this view.');
 $('resolution').textContent=size+' × '+size;
 $('yawLabel').textContent=$('yaw').value+'°';$('zoomLabel').textContent=Math.round(Number($('zoom').value)*100)+'%';
}
function shouldDrawBase(){if(!$('base').checked)return false;if(!calibration||slots.some(s=>!s.enabled||!s.image))return true;return slots.some(s=>{const l=calibration.layers[s.id];return l&&[s.a,s.b,s.c].some((name,i)=>{const p=project(name),r=l.rest[i];return p&&r&&(Math.abs(p.x-r.x)+Math.abs(p.y-r.y)>.2);});});}
function fittedLayers(target){
 if(calibration)drawCalibratedOutfit(target,slots,project,calibration);else for(const s of slots.filter(s=>s.enabled&&s.image&&s.a).sort((a,b)=>depthFor(a,project)-depthFor(b,project)))drawLayer(target,s,project);
}
// For a complete source-worn outfit, use the actual base mesh only as a seam
// underlay where artwork bounds enclose the uncovered pixel. Do not expose the
// base shoes/helmet beyond the intended outfit silhouette. Removed pieces show
// the real underlying character instead of a baked full-body cutout.
let gapCanvas=null,outfitCanvas=null;
function paintBase(target,knownOutfit=null){
 if(!shouldDrawBase())return;
 if(!calibration||slots.some(s=>!s.enabled||!s.image)){engine.renderBase(target);return;}
 const w=target.canvas.width,h=target.canvas.height,limit=Math.max(3,Math.round(w*.045));
 if(!gapCanvas||gapCanvas.width!==w||gapCanvas.height!==h)gapCanvas=canvasOf(w,h);
 const gc=gapCanvas.getContext('2d',{willReadFrequently:true});gc.clearRect(0,0,w,h);engine.renderBase(gc);
 if(!knownOutfit){if(!outfitCanvas||outfitCanvas.width!==w||outfitCanvas.height!==h)outfitCanvas=canvasOf(w,h);const oc=outfitCanvas.getContext('2d',{willReadFrequently:true});oc.clearRect(0,0,w,h);fittedLayers(oc);knownOutfit=outfitCanvas;}
 const src=knownOutfit.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data,base=gc.getImageData(0,0,w,h),b=base.data;
 const dirs=[[1,0],[0,1],[1,1],[1,-1]];
 function find(x,y,dx,dy){for(let k=1;k<=limit;k++){const a=x+k*dx,c=y+k*dy;if(a<0||a>=w||c<0||c>=h)break;if(src[(c*w+a)*4+3]>160)return true;}return false;}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;if(!b[i+3])continue;if(src[i+3]||!dirs.some(([dx,dy])=>find(x,y,dx,dy)&&find(x,y,-dx,-dy)))b[i+3]=0;}
 gc.putImageData(base,0,0);target.drawImage(gapCanvas,0,0);
}
function drawComposite(target,side,partsOnly=false){
 const w=target.canvas.width,h=target.canvas.height;target.clearRect(0,0,w,h);target.save();target.imageSmoothingEnabled=false;if(side<0){target.translate(w,0);target.scale(-1,1);}
 if(calibration&&!partsOnly&&shouldDrawBase()&&slots.every(s=>s.enabled&&s.image)){
 if(!outfitCanvas||outfitCanvas.width!==w||outfitCanvas.height!==h)outfitCanvas=canvasOf(w,h);const oc=outfitCanvas.getContext('2d',{willReadFrequently:true});oc.clearRect(0,0,w,h);fittedLayers(oc);paintBase(target,outfitCanvas);target.drawImage(outfitCanvas,0,0);
 }else{if(!partsOnly)paintBase(target);fittedLayers(target);}
 target.restore();
}
function render(){
 if(!selectedClip())return;
 engine.sample(current,elapsed);
 drawComposite(ctx,facing);
 if($('bones').checked){ctx.save();ctx.fillStyle='#d8f568';ctx.strokeStyle='#111';for(const b of engine.bones){const p=project(b);if(!p||!Number.isFinite(p.x+p.y))continue;let x=facing>0?p.x:preview.width-p.x;ctx.fillRect(x-1,p.y-1,3,3);}ctx.restore();}
 const c=selectedClip();$('scrub').max=c.duration||1;$('scrub').value=elapsed;$('time').textContent=elapsed.toFixed(2)+'s';
}
function animate(now){requestAnimationFrame(animate);if(busy){last=now;return;}const delta=Math.min(.1,(now-last)/1000);last=now;if(playing&&selectedClip())elapsed=(elapsed+delta)%(selectedClip().duration||1);render();}
function changeFacing(side){facing=side;$('right').classList.toggle('selected',side===1);$('left').classList.toggle('selected',side===-1);$('faceLabel').textContent=side===1?'RIGHT':'LEFT (MIRRORED)';}
function setPlaying(v){playing=v;$('play').textContent=v?'Pause':'Play';}
function setupDemo(){
 engine.loadDemo();rigName='Studio sample';referenceImage=null;calibration=null;$('fitReport').textContent='Load a worn reference and its matching eight-piece sheet.';$('fitReport').dataset.state='';$('refPreview').hidden=true;
 slots=createSlots(engine.bones);demoParts(slots);selected=0;resetMapping();configureView();refreshSlots();refreshInspector();updateAutoFit();$('rigStatus').textContent='Original sample rig / five animation clips';notice('Sample loaded. Replace it with your own animated GLB.');setPlaying(true);
}
$('demo').onclick=()=>{if(!busy)setupDemo();};
function depthMap(){
 for(const group of ['arm','leg','boot']){
  const far=slots.find(x=>x.id===group+'-far'),near=slots.find(x=>x.id===group+'-near');if(!far||!near)continue;
  if(depthFor(far,project)>depthFor(near,project)){for(const k of ['a','b','c']){const a=near[k];near[k]=far[k];far[k]=a;}}
 }
}
async function importRig(file){
 if(!file||busy)return;busy=true;updateAutoFit();
 try{notice('Importing '+file.name+'…');await engine.loadGLB(file);rigName=file.name;calibration=null;slots=createSlots(engine.bones);selected=0;
 $('yaw').value=engine.recommendedYaw??30;configureView();resetMapping();depthMap();refreshSlots();refreshInspector();$('rigStatus').textContent=file.name+' • '+(engine.boneCount??engine.bones.length)+' joints • '+engine.clips.length+' clips';notice((engine.importWarnings||[]).join('; ')||'Rig loaded. Add matching worn artwork and equipment.');setPlaying(!!engine.clips.length);}
 catch(err){notice('GLB import failed: '+err.message);throw err;}finally{busy=false;updateAutoFit();}
}
$('rigFile').onchange=async e=>{try{await importRig(e.target.files[0]);}catch{}};
$('allParts').onchange=async e=>{const fs=[...e.target.files]; if(busy)return;await Promise.all(fs.slice(0,8).map((f,i)=>setPart(i,f)));notice('Loaded '+Math.min(fs.length,8)+' individual pieces in slot order.');tryAutoFit();};
const boardOrder=['helmet','chest','arm-near','arm-far','leg-near','leg-far','boot-near','boot-far'];
function split8(image){
 const c=canvasOf(image.width,image.height),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);const tiles=[];
 for(let t=0;t<8;t++){const x0=Math.floor(t%4*image.width/4),x1=Math.floor((t%4+1)*image.width/4),y0=Math.floor(Math.floor(t/4)*image.height/2),y1=Math.floor((Math.floor(t/4)+1)*image.height/2),w=x1-x0,h=y1-y0;
 const data=g.getImageData(x0,y0,w,h).data;let a=w,b=h,d=0,e=0,visible=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>8){visible++;a=Math.min(a,x);b=Math.min(b,y);d=Math.max(d,x+1);e=Math.max(e,y+1);}
 if(!visible||visible>w*h*.96)throw Error('Cell '+(t+1)+' is blank or lacks transparent margins. Use a transparent 4×2 board.');
 const cut=canvasOf(d-a,e-b);cut.getContext('2d').drawImage(c,x0+a,y0+b,d-a,e-b,0,0,d-a,e-b);tiles.push(cut);}
 return tiles;
}
async function importBoard(file){
 if(!file||busy)return;busy=true;updateAutoFit();try{const image=await loadImage(file),tiles=split8(image);image.close?.();for(let i=0;i<8;i++){const s=slots.find(x=>x.id===boardOrder[i]);s.image?.close?.();s.image=tiles[i];s.sourceName=file.name+' / '+boardOrder[i];s.enabled=true;}depthMap();invalidateFit();refreshSlots();refreshInspector();$('boardStatus').textContent=file.name+' • 8 parts split and assigned';notice('Eight independent pieces loaded.');}catch(err){notice('Sheet import failed: '+err.message);throw err;}finally{busy=false;updateAutoFit();}tryAutoFit();
}
$('boardFile').onchange=async e=>{try{await importBoard(e.target.files[0]);}catch{}};
async function importReference(f){
 if(!f)return;referenceImage?.close?.();referenceImage=await loadImage(f);if(referenceURL)URL.revokeObjectURL(referenceURL);referenceURL=URL.createObjectURL(f);$('refPreview').src=referenceURL;$('refPreview').hidden=false;$('refStatus').textContent=f.name;$('opacity').value=0;$('opacity').dispatchEvent(new Event('input'));invalidateFit();tryAutoFit();
}
$('reference').onchange=async e=>{try{await importReference(e.target.files[0]);}catch(err){notice('Reference import failed: '+err.message);}};
async function importTracks(files){try{for(const f of files)await engine.importAnimationTracks(f);resetMapping();$('trackStatus').textContent=files.length+' authored companion clip(s) loaded';notice('Animation tracks imported.');invalidateFit();tryAutoFit();}catch(err){notice('Track import failed: '+err.message);throw err;}}
$('trackFile').onchange=async e=>{try{await importTracks([...e.target.files]);}catch{}};
function tryAutoFit(){updateAutoFit();if(!$('autofit').disabled&&!calibration)autoFit();}
function autoFit(){
 if($('autofit').disabled)return;const old=current,oldT=elapsed;busy=true;setPlaying(false);updateAutoFit();try{
 const neutral=mapping.idle||engine.defaultClip||mapping.walk;if(!neutral)throw Error('Choose a neutral authored clip first.');
 engine.sample(neutral,0);depthMap();const base=canvasOf(preview.width,preview.height);engine.renderBase(base.getContext('2d'));
 calibration=calibrateWornReference({image:referenceImage,slots,project,width:preview.width,height:preview.height,baseImage:base,alignment:{scale:Number($('refScale').value),offsetX:Number($('refX').value),offsetY:Number($('refY').value)}});
 $('base').checked=false;current=neutral;elapsed=0;refreshClips();refreshSlots();refreshInspector();const report=calibration.report;const complete=report.slots.filter(x=>x.visible>0).length;
 $('fitReport').textContent='Reference fitted: '+complete+'/8 visible parts, '+report.visiblePixels.toLocaleString()+' pixels registered. Mask separation estimate '+report.confidence+'% (not an art score). Review each animation and hidden surfaces, especially turns and attacks.';
 $('fitReport').dataset.state=report.confidence>=75&&complete===8?'ready':'warning';
 notice('Worn artwork is now the moving outfit. The base can fill exposed joints during motion.');
 }catch(err){calibration=null;current=old;elapsed=oldT;$('fitReport').textContent='Auto-fit failed: '+err.message;$('fitReport').dataset.state='warning';notice('Review rig mapping and transparent source images.');}
 finally{busy=false;updateAutoFit();render();}
}
$('autofit').onclick=autoFit;
$('opacity').oninput=()=>{$('refPreview').style.opacity=Number($('opacity').value)/100;$('opacityLabel').textContent=$('opacity').value+'%';};
$('size').onchange=()=>{configureView();tryAutoFit();};$('yaw').oninput=$('zoom').oninput=configureView;$('yaw').onchange=$('zoom').onchange=tryAutoFit;
$('play').onclick=()=>setPlaying(!playing);$('left').onclick=()=>changeFacing(-1);$('right').onclick=()=>changeFacing(1);
$('scrub').oninput=()=>{elapsed=Number($('scrub').value);setPlaying(false);};
function step(dir){if(!selectedClip())return;setPlaying(false);elapsed=Math.max(0,Math.min(selectedClip().duration,elapsed+dir/Number($('fps').value)));} $('next').onclick=()=>step(1);$('prev').onclick=()=>step(-1);
function profile(){return {version:1,rig:rigName,view:{yaw:Number($('yaw').value),zoom:Number($('zoom').value),cell:preview.width},mapping,slots:slots.map(({image,...s})=>s)};}
function download(blob,name){const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);}
$('saveFit').onclick=()=>download(new Blob([JSON.stringify(profile(),null,2)],{type:'application/json'}),'neon-swan-fit.json');
$('loadFit').onchange=async e=>{try{const p=JSON.parse(await e.target.files[0].text());if(p.version!==1||!Array.isArray(p.slots))throw Error('Unsupported fit format');for(const s of slots){const v=p.slots.find(x=>x.id===s.id);if(!v)continue;for(const k of ['a','b','c'])if(v[k]===''||engine.bones.includes(v[k]))s[k]=v[k];for(const k of ['width','scale','pivotX','pivotY','offsetX','offsetY','angle','depth','endY','hinge'])if(Number.isFinite(v[k]))s[k]=v[k];if(typeof v.enabled==='boolean')s.enabled=v.enabled;}for(const a of actions)if(engine.clips.some(c=>c.name===p.mapping?.[a]))mapping[a]=p.mapping[a];if(p.view){$('yaw').value=p.view.yaw;$('zoom').value=p.view.zoom;if([...$('size').options].some(o=>Number(o.value)===p.view.cell)){$('size').value=p.view.cell;preview.width=preview.height=p.view.cell;baseCanvas.width=baseCanvas.height=p.view.cell;}configureView();}refreshSlots();refreshInspector();refreshMapping();notice('Fit profile restored. Load the original PNG pieces separately.');}catch(err){notice('Fit profile failed: '+err.message);}};
function png(c){return new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('PNG encoding failed')),'image/png'));}
function frameLayer(c,side,name){
 const g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);g.imageSmoothingEnabled=false;g.save();if(side<0){g.translate(c.width,0);g.scale(-1,1);}
 if(name==='base'){paintBase(g);}else{const s=slots.find(s=>s.id===name);if(s?.enabled&&s.image&&s.a){if(calibration)drawCalibratedLayer(g,s,project,calibration);else drawLayer(g,s,project);}}
 g.restore();
}
function yieldUI(){return new Promise(r=>setTimeout(r,0));}
async function exportZip(){
 if(busy)return;
 if(referenceImage&&!calibration){tryAutoFit();if(!calibration){notice('Complete and auto-fit the worn reference before exporting.');return;}}
 const valid=actions.filter(a=>engine.clips.some(c=>c.name===mapping[a]));if(!valid.length){notice('Map at least one animation clip before exporting.');return;}
 const bad=slots.filter(s=>s.enabled&&s.image&&(!s.a||!project(s.a)));if(bad.length){notice('Unmapped layers: '+bad.map(s=>s.label).join(', '));return;}
 const fps=Number($('fps').value),size=preview.width,both=$('both').checked,split=$('layers').checked,oldTime=elapsed,oldClip=current,oldPlaying=playing;
 busy=true;setPlaying(false);$('export').disabled=true;const locked=[...document.querySelectorAll('input,select,button')].filter(x=>!x.disabled&&x.id!=='export');locked.forEach(x=>x.disabled=true);const zip=new JSZip();
 const sourceLayers=slots.filter(s=>s.enabled&&s.image&&s.a);
 const layers=['composite',...(split?($('base').checked?['base']:[]).concat(sourceLayers.map(s=>s.id)):[])];
 const neutral=canvasOf(size,size),ng=neutral.getContext('2d',{willReadFrequently:true});engine.sample(mapping.idle||mapping[valid[0]],0);drawComposite(ng,1);const nd=ng.getImageData(0,0,size,size).data;let ground=0;for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(nd[(y*size+x)*4+3]>0)ground=y+1;neutral.width=neutral.height=1;
 const manifest={schema:'neon-swan-sprite-atlas/v1',rig:rigName,fitMethod:calibration?'worn-reference segmented joint registration':'manual projected pieces',fitReport:calibration?.report??null,frame:{width:size,height:size,origin:{x:size/2,y:ground||size*.9},originDefinition:'Fixed horizontal center and bottom edge of neutral visible silhouette; review foot contact separately.',coordinateSpace:'pixel edges, +x right +y down'},fps,facings:both?['right','left']:['right'],leftFacing:'horizontal mirror of right',view:profile().view,slots:profile().slots,animations:{},notes:'Composite and independent layers share the same frame rectangle and origin; sort in layer_order per frame. Generated fit is a candidate: review hidden surfaces, neutral segmentation, clipping and all actual motions before shipping.'};
 try{
 for(const action of valid){
 const clip=engine.clips.find(c=>c.name===mapping[action]);const count=Math.max(1,Math.ceil(clip.duration*fps-1e-4));if(count>600)throw Error('Clip '+action+' is too long; lower the sample rate or trim the clip.');
 const maxCols=Math.max(1,Math.floor(2048/size)),maxRows=Math.max(1,Math.floor(2048/size)),maxFrames=maxCols*maxRows; const spec={clip:clip.name,duration:clip.duration,loop:['idle','walk','run'].includes(action),frames:count,facings:{}};
 for(const side of (both?[1,-1]:[1])){
 const face=side===1?'right':'left',frec={frames:[],atlases:[]};spec.facings[face]=frec;
 for(let first=0;first<count;first+=maxFrames){
 const n=Math.min(maxFrames,count-first),cols=Math.min(maxCols,n),rows=Math.ceil(n/cols);
 const sheets=new Map(layers.map(l=>[l,canvasOf(cols*size,rows*size)]));const frame=canvasOf(size,size),fg=frame.getContext('2d');
 const paths=Object.fromEntries(layers.map(l=>[l,'atlases/'+action+'/'+face+'/'+l+'_'+String(first).padStart(4,'0')+'.png']));
 for(let i=0;i<n;i++){
 const tick=first+i,t=Math.min(clip.duration,tick/fps),x=i%cols*size,y=Math.floor(i/cols)*size;engine.sample(clip.name,t);
 drawComposite(fg,side);sheets.get('composite').getContext('2d').drawImage(frame,x,y);
 for(const l of layers.slice(1)){frameLayer(frame,side,l);sheets.get(l).getContext('2d').drawImage(frame,x,y);}
 const layer_order=sourceLayers.slice().sort((a,b)=>depthFor(a,project)-depthFor(b,project)).map(s=>s.id);
 frec.frames.push({index:tick,time:t,duration:Math.min(1/fps,Math.max(0,clip.duration-t))||1/fps,rect:[x,y,size,size],atlases:paths,layer_order:$('base').checked?['base',...layer_order]:layer_order});
 if(i%8===0){$('exportStatus').textContent='Baking '+action+' / '+face+' • '+(tick+1)+' of '+count;await yieldUI();}
 }
 for(const [l,c] of sheets){zip.file(paths[l],await png(c));c.width=c.height=1;}
 frec.atlases.push({first,count:n,columns:cols,rows,files:paths});frame.width=frame.height=1;
 }
 }
 manifest.animations[action]=spec;
 }
 zip.file('manifest.json',JSON.stringify(manifest,null,2));zip.file('fit.json',JSON.stringify(profile(),null,2));zip.file('README.txt','NEON SWAN STUDIO\n\nImport the transparent composite atlases or use the optional separate layers. manifest.json records frame rectangles, durations in seconds, orientation and common origin; layer_order gives the rendering order per sample. The left facing is mirrored, not a separate rear view. Inspect every used clip and pose before shipping. Unmapped motions are omitted. No original GLB or source artwork is included; retain your originals.\n');
 $('exportStatus').textContent='Packing transparent PNGs…';await yieldUI();const blob=await zip.generateAsync({type:'blob',compression:'STORE'});download(blob,'neon-swan-sprites.zip');$('exportStatus').textContent='Exported '+valid.length+' animation(s), '+(both?2:1)+' facing(s), '+Math.round(blob.size/1024)+' KiB. Missing mappings: '+actions.filter(a=>!valid.includes(a)).join(', ').replace(/^$/,'none')+'.';
 }catch(err){$('exportStatus').textContent='Export failed: '+err.message;notice('Export failed. Check mappings and source files.');}finally{busy=false;locked.forEach(x=>x.disabled=false);$('export').disabled=false;updateAutoFit();current=oldClip;elapsed=oldTime;setPlaying(oldPlaying);}
}
$('export').onclick=exportZip;
setupDemo();requestAnimationFrame(animate);
window.neonSwan={engine,profile,exportZip,setupDemo,slots:()=>slots,selectClip,drawComposite,render,importRig,importBoard,importReference,importTracks,autoFit,calibration:()=>calibration};
