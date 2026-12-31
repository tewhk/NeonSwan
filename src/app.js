import JSZip from 'jszip';
import {RigEngine} from './rig.js';
import {createSlots,demoParts,drawLayer,depthFor} from './layers.js';

const $=id=>document.getElementById(id), preview=$('preview'), ctx=preview.getContext('2d'), baseCanvas=document.createElement('canvas');
baseCanvas.width=baseCanvas.height=288;
const engine=new RigEngine(baseCanvas);
const actions=['idle','walk','run','jump','attack'];
let slots=[], selected=0, current='idle', facing=1, playing=true, elapsed=0, last=performance.now(), busy=false, mapping={}, referenceURL=null, rigName='Studio sample';
const project=name=>name?engine.project(name):null;
function selectedClip(){return engine.clips.find(x=>x.name===current);}
function notice(text){$('warning').textContent=text;}
function resetMapping(){
 mapping={};
 for(const a of actions){const c=engine.clips.find(x=>x.name.toLowerCase()===a) || engine.clips.find(x=>x.name.toLowerCase().includes(a));mapping[a]=c?.name||'';}
 current=engine.clips[0]?.name||'';
 elapsed=0;refreshClips();refreshMapping();
}
function selectClip(name){if(!name)return;current=name;elapsed=0;refreshClips();}
function refreshClips(){
 $('clips').replaceChildren(...engine.clips.map(c=>{const b=document.createElement('button');b.textContent=c.name;b.className=c.name===current?'selected':'';b.onclick=()=>selectClip(c.name);return b;}));
}
function refreshMapping(){
 $('mapping').replaceChildren(...actions.map(a=>{const row=document.createElement('div');row.className='mapping-row';const lab=document.createElement('span');lab.textContent=a;const sel=document.createElement('select');sel.append(new Option('Not mapped',''));for(const c of engine.clips)sel.append(new Option(c.name,c.name));sel.value=mapping[a];sel.onchange=()=>mapping[a]=sel.value;row.append(lab,sel);return row;}));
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
async function setPart(index,file){try{if(!file)return;(slots[index].image?.close)?.call(slots[index].image);slots[index].image=await loadImage(file);slots[index].sourceName=file.name;slots[index].enabled=true;refreshSlots();refreshInspector();notice('Loaded '+file.name);}catch(e){notice('Could not read '+file?.name+': '+e.message);}}
function refreshInspector(){
 const wrap=$('inspect');wrap.replaceChildren();const s=slots[selected];if(!s)return;
 const title=document.createElement('div');title.className='fit-name';title.textContent=s.label;wrap.append(title);
 const upload=document.createElement('label');upload.className='upload';upload.textContent=s.sourceName||'Replace layer image';const file=document.createElement('input');file.type='file';file.accept='image/png,image/webp';file.onchange=()=>setPart(selected,file.files[0]);upload.append(file);wrap.append(upload);
 for(const [k,label] of [['a','Start joint'],['b','Mid / end joint'],['c','End joint (optional)']]){
 const l=document.createElement('label');l.textContent=label;const select=document.createElement('select');select.append(new Option('None',''));engine.bones.forEach(n=>select.append(new Option(n,n)));select.value=s[k]||'';select.onchange=()=>{s[k]=select.value;refreshSlots();};l.append(select);wrap.append(l);
 }
 const grid=document.createElement('div');grid.className='fit-grid';
 for(const [k,label,min,max,step] of [['scale','Length',.05,4,.05],['width','Width',.05,4,.05],['pivotX','Pivot X',0,1,.05],['pivotY','Pivot Y',0,1,.05],['endY','End Y',0,1,.05],['hinge','Bend Y',.05,.95,.05],['offsetX','Offset X px',-300,300,1],['offsetY','Offset Y px',-300,300,1],['angle','Rotation °',-360,360,1],['depth','Depth bias',-100,100,.1]]){
 let l=document.createElement('label');l.textContent=label;let n=document.createElement('input');n.type='number';n.min=min;n.max=max;n.step=step;n.value=s[k]??0;n.oninput=()=>{const v=Number(n.value);if(n.value!==''&&Number.isFinite(v))s[k]=Math.min(max,Math.max(min,v));};l.append(n);grid.append(l);
 }wrap.append(grid);
 let remove=document.createElement('button');remove.className='secondary wide';remove.textContent='Clear this layer';remove.onclick=()=>{(s.image?.close)?.call(s.image);s.image=null;s.sourceName='';refreshSlots();refreshInspector();};wrap.append(remove);
}
function configureView(){
 const size=Number($('size').value); if(preview.width!==size){const ratio=size/preview.width;preview.width=preview.height=size;baseCanvas.width=baseCanvas.height=size;for(const s of slots){s.offsetX*=ratio;s.offsetY*=ratio;}}
 engine.setView({yaw:Number($('yaw').value),scale:Number($('zoom').value)});
 $('resolution').textContent=size+' × '+size;
 $('yawLabel').textContent=$('yaw').value+'°';$('zoomLabel').textContent=Math.round(Number($('zoom').value)*100)+'%';
}
function drawComposite(target,side,partsOnly=false){
 const w=target.canvas.width,h=target.canvas.height;target.clearRect(0,0,w,h);target.save();target.imageSmoothingEnabled=false;if(side<0){target.translate(w,0);target.scale(-1,1);}
 if($('base').checked&&!partsOnly)engine.renderBase(target);
 for(const s of slots.filter(s=>s.enabled&&s.image&&s.a).sort((a,b)=>depthFor(a,project)-depthFor(b,project)))drawLayer(target,s,project);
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
 engine.loadDemo();rigName='Studio sample';
 slots=createSlots(engine.bones);demoParts(slots);selected=0;resetMapping();configureView();refreshSlots();refreshInspector();$('rigStatus').textContent='Original sample rig / five animation clips';notice('Sample loaded. Replace it with your own animated GLB.');setPlaying(true);
}
$('demo').onclick=()=>{if(!busy)setupDemo();};
$('rigFile').onchange=async e=>{const file=e.target.files[0];if(!file||busy)return;busy=true;try{notice('Importing '+file.name+'…');await engine.loadGLB(file);rigName=file.name;slots=createSlots(engine.bones);selected=0;configureView();resetMapping();refreshSlots();refreshInspector();$('rigStatus').textContent=file.name+' • '+engine.bones.length+' joints • '+engine.clips.length+' clips';notice(engine.clips.length?'Rig loaded. Review the automatic bone mapping.':'No animation clips: supply an animated GLB.');setPlaying(!!engine.clips.length);}catch(err){notice('GLB import failed: '+err.message);}finally{busy=false;}};
$('allParts').onchange=async e=>{const fs=[...e.target.files]; if(busy)return;await Promise.all(fs.slice(0,8).map((f,i)=>setPart(i,f)));notice('Loaded '+Math.min(fs.length,8)+' pieces in selection order; review their slot assignments.');};
$('reference').onchange=e=>{const f=e.target.files[0];if(!f)return;if(referenceURL)URL.revokeObjectURL(referenceURL);referenceURL=URL.createObjectURL(f);$('refPreview').src=referenceURL;$('refPreview').hidden=false;$('refStatus').textContent=f.name;$('opacity').value=40;$('opacity').dispatchEvent(new Event('input'));};
$('opacity').oninput=()=>{$('refPreview').style.opacity=Number($('opacity').value)/100;$('opacityLabel').textContent=$('opacity').value+'%';};
$('size').onchange=()=>configureView();$('yaw').oninput=$('zoom').oninput=configureView;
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
 if(name==='base')engine.renderBase(g);else{const s=slots.find(s=>s.id===name);if(s?.enabled&&s.image&&s.a)drawLayer(g,s,project);}
 g.restore();
}
function yieldUI(){return new Promise(r=>setTimeout(r,0));}
async function exportZip(){
 if(busy)return;
 const valid=actions.filter(a=>engine.clips.some(c=>c.name===mapping[a]));if(!valid.length){notice('Map at least one animation clip before exporting.');return;}
 const bad=slots.filter(s=>s.enabled&&s.image&&(!s.a||!project(s.a)));if(bad.length){notice('Unmapped layers: '+bad.map(s=>s.label).join(', '));return;}
 const fps=Number($('fps').value),size=preview.width,both=$('both').checked,split=$('layers').checked,oldTime=elapsed,oldClip=current,oldPlaying=playing;
 busy=true;setPlaying(false);$('export').disabled=true;const zip=new JSZip();
 const sourceLayers=slots.filter(s=>s.enabled&&s.image&&s.a);
 const layers=['composite',...(split?($('base').checked?['base']:[]).concat(sourceLayers.map(s=>s.id)):[])];
 const neutral=canvasOf(size,size),ng=neutral.getContext('2d',{willReadFrequently:true});engine.sample(mapping.idle||mapping[valid[0]],0);drawComposite(ng,1);const nd=ng.getImageData(0,0,size,size).data;let ground=0;for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(nd[(y*size+x)*4+3]>0)ground=y+1;neutral.width=neutral.height=1;
 const manifest={schema:'neon-swan-sprite-atlas/v1',rig:rigName,frame:{width:size,height:size,origin:{x:size/2,y:ground||size*.9},originDefinition:'Fixed horizontal center and bottom edge of neutral visible silhouette; review foot contact separately.',coordinateSpace:'pixel edges, +x right +y down'},fps,facings:both?['right','left']:['right'],leftFacing:'horizontal mirror of right',view:profile().view,slots:profile().slots,animations:{},notes:'Composite is ready to draw. Independent layers share the same frame rectangle and origin; sort in layer_order per frame. Art files and skin weights are not modified. Review clipping, mapping and occlusion.'};
 try{
 for(const action of valid){
 const clip=engine.clips.find(c=>c.name===mapping[action]);const count=Math.max(1,Math.ceil(clip.duration*fps));if(count>600)throw Error('Clip '+action+' is too long; lower the sample rate or trim the clip.');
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
 }catch(err){$('exportStatus').textContent='Export failed: '+err.message;notice('Export failed. Check mappings and source files.');}finally{busy=false;$('export').disabled=false;current=oldClip;elapsed=oldTime;setPlaying(oldPlaying);}
}
$('export').onclick=exportZip;
setupDemo();requestAnimationFrame(animate);
window.neonSwan={engine,profile,exportZip,setupDemo,slots:()=>slots,selectClip,drawComposite,render};
