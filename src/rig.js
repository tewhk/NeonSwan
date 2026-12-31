// Local-only articulated rig preview and deterministic sprite sampling.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const $rad=T.MathUtils.degToRad;
function demo(){
  const root=new T.Group(), joints={}; root.name='TinCourier';
  const joint=(name,parent,x,y,z)=>{let n=new T.Bone();n.name=name;n.position.set(x,y,z);parent.add(n);joints[name]=n;return n};
  const palette=[0x334058,0x83dbca,0xfeb563,0x172436,0xf5ead4,0xdc6674];
  const mats=palette.map(color=>new T.MeshStandardMaterial({color,roughness:.85,flatShading:true}));
  function block(parent,x,y,z,w,h,d,m){const o=new T.Mesh(new T.BoxGeometry(w,h,d),mats[m]);o.position.set(x,y,z);parent.add(o);return o}
  const hip=joint('Hips',root,0,.96,0), spine=joint('Spine',hip,0,.10,0), chest=joint('Chest',spine,0,.29,0),neck=joint('Neck',chest,0,.20,0),head=joint('Head',neck,0,.14,0);
  block(hip,0,.015,0,.40,.24,.27,0);block(spine,0,.09,0,.35,.26,.25,3);block(chest,0,.02,0,.52,.34,.29,1);block(chest,.10,.03,.16,.14,.10,.035,2);
  block(neck,0,.035,0,.16,.12,.17,3);block(head,0,.055,0,.40,.32,.32,4);block(head,0,.085,.153,.33,.115,.056,0);block(head,.09,.085,.188,.072,.044,.014,1);
  for(const side of ['Left','Right']){
    const s=side==='Left'?1:-1;
    let u=joint(side+'UpperArm',chest,.315*s,.115,0),l=joint(side+'LowerArm',u,.035*s,-.255,0),h=joint(side+'Hand',l,0,-.235,.018);
    block(u,0,-.112,0,.142,.24,.16,1);block(l,0,-.105,0,.135,.20,.14,0);block(h,0,-.045,.005,.14,.12,.145,2);
    let t=joint(side+'UpperLeg',hip,.13*s,-.09,0),sh=joint(side+'LowerLeg',t,0,-.36,0),f=joint(side+'Foot',sh,0,-.35,0);
    block(t,0,-.15,0,.185,.32,.20,0);block(sh,0,-.15,0,.16,.31,.17,1);block(f,0,-.064,.047,.195,.15,.30,3);
  }
  function clip(name,length,pose,n=16){
    let times=[],pos=[],rots=Object.fromEntries(Object.keys(joints).map(k=>[k,[]]));
    for(let i=0;i<=n;i++){let d=pose(i/n);times.push(length*i/n);pos.push(d.x||0,.96+(d.y||0),d.z||0);
      for(const k of Object.keys(joints)){let a=d[k]||[0,0,0],q=new T.Quaternion().setFromEuler(new T.Euler(...a.map($rad),'XYZ'));rots[k].push(...q.toArray())}}
    const tracks=[new T.VectorKeyframeTrack('Hips.position',times,pos)];
    for(const k of Object.keys(joints)) if(rots[k].some((v,i)=>Math.abs(v-(i%4===3?1:0))>1e-6))tracks.push(new T.QuaternionKeyframeTrack(k+'.quaternion',times,rots[k]));
    return new T.AnimationClip(name,length,tracks);
  }
  const sin=p=>Math.sin(p*2*Math.PI), gait=(p,run)=>{let s=sin(p),mag=run?43:25;
    let d={y:(run?.08:.038)*Math.abs(s),Chest:[run?12:3,s*7,0],Head:[run?-8:0,-s*4,0],Hips:[0,-s*5,0]};
    for(const [side,q] of [['Left',s],['Right',-s]]){d[side+'UpperLeg']=[-mag*q,0,0];d[side+'LowerLeg']=[(run?62:35)*Math.max(-q,0),0,0];d[side+'Foot']=[-10*Math.max(-q,0),0,0];d[side+'UpperArm']=[mag*q,0,0];d[side+'LowerArm']=[run?-64+18*q:-16+9*q,0,0]}return d;};
  const clips=[clip('idle',1.6,p=>({y:.012*sin(p),Chest:[2*sin(p),0,0],Head:[-sin(p)*2,0,0],LeftLowerArm:[-14,0,0],RightLowerArm:[-14,0,0]})),
    clip('walk',.9,p=>gait(p,false)),clip('run',.62,p=>gait(p,true)),
    clip('jump',.95,p=>{let arc=Math.max(0,Math.sin(Math.PI*T.MathUtils.clamp((p-.15)/.7,0,1))), crouch=Math.max(0,1-Math.abs(p-.12)/.12)+Math.max(0,1-Math.abs(p-.88)/.12);
      return {y:.30*arc-.10*crouch,Chest:[12*crouch,0,0],LeftUpperLeg:[-30*arc-28*crouch,0,0],RightUpperLeg:[-42*arc-28*crouch,0,0],LeftLowerLeg:[54*arc+52*crouch,0,0],RightLowerLeg:[59*arc+52*crouch,0,0],LeftUpperArm:[-63*arc+12*crouch,0,0],RightUpperArm:[-63*arc+12*crouch,0,0]};}),
    clip('attack',.72,p=>{const tri=(a,b,c)=>Math.max(0,Math.min((p-a)/(b-a),(c-p)/(c-b))), load=tri(0,.30,.53),hit=tri(.30,.55,1);return {y:-.045*load,z:.10*hit,Chest:[6*load+12*hit,-32*load+38*hit,0],RightUpperArm:[38*load-90*hit,0,0],RightLowerArm:[-70*load-6*hit,0,0],LeftUpperArm:[-25*load+17*hit,0,0],LeftLowerArm:[-33*(load+hit),0,0],LeftUpperLeg:[-15*hit,0,0],RightUpperLeg:[13*hit,0,0],Head:[0,18*load-20*hit,0]};},24)];
  return {root,clips};
}

function release(root){if(!root)return;const geo=new Set(),mats=new Set(),tex=new Set(),skeletons=new Set();
  root.traverse(n=>{if(n.skeleton)skeletons.add(n.skeleton);if(n.geometry)geo.add(n.geometry);for(const m of [].concat(n.material||[])){mats.add(m);for(const v of Object.values(m))if(v?.isTexture)tex.add(v)}});
  for(const t of tex){t.dispose();t.source?.data?.close?.()}for(const s of skeletons)s.dispose();for(const m of mats)m.dispose();for(const g of geo)g.dispose();}
export class RigEngine{
  constructor(canvas){this.canvas=canvas;this.scene=new T.Scene();this.camera=new T.OrthographicCamera(-1,1,1,-1,.01,100);this.renderer=null;this.clips=[];this.bones=[];this._nodes=new Map();this._actions=new Map();this.yaw=24;this.scale=1;this._generation=0;this.helperNames=[];this.preferredClips={};this.defaultClip='';this.fitAnchors=[];this.recommendedYaw=24;this._nodeIndices=new Map();this._helperEntries=new Map();
    this.scene.add(new T.HemisphereLight(0xffffff,0xb9b4c1,1.6));const key=new T.DirectionalLight(0xfff4e2,1.65);key.position.set(3,5,4);this.scene.add(key);}
  loadDemo(){this._generation++;this.importWarnings=[];this.selectedScene=null;const {root,clips}=demo();this._install(root,clips);return this;}
  async loadGLB(file){const generation=++this._generation;if(!file?.arrayBuffer)throw Error('Choose an embedded, rigged .glb file.');if(file.size>64*1024*1024)throw Error('Use a GLB smaller than 64 MiB for this browser prototype.');
    const data=await file.arrayBuffer(),v=new DataView(data);if(data.byteLength<20||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==data.byteLength||v.getUint32(16,true)!==0x4e4f534a)throw Error('Expected a complete binary glTF 2.0 (.glb).');
    const length=v.getUint32(12,true);if(length>data.byteLength-20)throw Error('Incomplete GLB JSON header.');
    const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,length)));
    if(!doc.skins?.length)throw Error('This GLB has no skin. Export the character with its armature and animation clips.');
    if(!doc.animations?.length)throw Error('This GLB has no embedded animation clips. Export the clips with the rig.');
    for(const item of [...(doc.buffers||[]),...(doc.images||[])])if(item.uri&&!/^data:/i.test(item.uri))throw Error('External resources are not supported. Embed textures and buffers in the GLB.');
    const ext=new Set([...(doc.extensionsRequired||[]),...(doc.extensionsUsed||[])]);for(const k of ['KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu'])if(ext.has(k))throw Error('This prototype needs an uncompressed GLB with PNG/JPEG textures (found '+k+').');
    const manager=new T.LoadingManager();manager.setURLModifier(url=>{if(!/^(data:|blob:)/i.test(url))throw Error('External resources are blocked.');return url;});
    const gltf=await new GLTFLoader(manager).parseAsync(data,'');if(generation!==this._generation){release(gltf.scene);throw Error('A newer rig replaced this import.');}
    // Multi-scene glTF exports can share a skeleton between an authored character scene
    // and a diagnostic scene. GLTFLoader cannot bind some duplicated scene clones.
    // Select the original valid rig without altering any imported geometry or skin weights.
    const validScene=scene=>{let skinned=0,invalid=0;scene.traverse(n=>{if(n.isSkinnedMesh){skinned++;if(!n.skeleton?.bones?.length||n.skeleton.bones.some(b=>!b?.isBone))invalid++;}});return skinned>0&&!invalid;};
    const selected=validScene(gltf.scene)?gltf.scene:gltf.scenes.find(validScene);
    if(!selected){release(gltf.scene);throw Error('No scene has a complete skinned mesh and skeleton. Re-export the character scene with its armature.');}
    this.selectedScene=gltf.scenes.indexOf(selected);
    this.importWarnings=selected===gltf.scene?[]:['Default scene skeleton is incomplete; using alternate scene '+(this.selectedScene+1)+' with the original rig.']; 
    this._install(selected,gltf.animations,gltf.parser.associations,doc.nodes,doc.extras?.neonSwanView);return this;}
  _install(root,clips,associations,sourceNodes,sourceView){clips=clips.filter(c=>Number.isFinite(c.duration)&&c.duration>0&&c.tracks.length);if(!clips.length){release(root);throw Error("No sampled animation was found. Export at least one nonzero-duration clip.");}
    const helpers=new Map(),helperName=/(?:^|[\s_.-])(ladder|helper|guide|reference|collider|collision|groundplane|floorplane)(?:$|[\s_.-])/i;
    root.traverse(n=>{if(n===root||n.isBone||!helperName.test(n.name))return;let key=n.name||'Helper',i=1;while(helpers.has(key))key=n.name+' #'+(++i);helpers.set(key,n);n.visible=false;});
    root.updateMatrixWorld(true);const bounds=new T.Box3();
    root.traverseVisible(n=>{if(n.isMesh&&n.geometry){if(n.isSkinnedMesh){n.computeBoundingBox();bounds.union(n.boundingBox.clone().applyMatrix4(n.matrixWorld));}else {n.geometry.computeBoundingBox();bounds.union(n.geometry.boundingBox.clone().applyMatrix4(n.matrixWorld));}}});
    const size=bounds.getSize(V()),mid=bounds.getCenter(V());
    if(bounds.isEmpty()||!Number.isFinite(size.length())||size.length()<1e-9){release(root);throw Error('The rig has no visible geometry.');}
    this._mixer?.stopAllAction();if(this.root){this.scene.remove(this.root);this._mixer.uncacheRoot(this.root);release(this.root);}this.root=root;this.scene.add(root);this._mixer=new T.AnimationMixer(root);this._current=null;this._actions.clear();this._nodes.clear();this._nodeIndices.clear();this.fitAnchors=[];this._helperEntries=helpers;this.helperNames=[...helpers.keys()];
    this.clips=[];for(const c of clips)this._addClip(c,'embedded');
    const register=(n)=>{let base=n.name||'Joint',k=base,i=1;while(this._nodes.has(k))k=base+' #'+(++i);this._nodes.set(k,n);};root.traverse(n=>{if(n.isBone)register(n);let id=associations?.get(n)?.nodes;if(Number.isInteger(id))this._nodeIndices.set(id,n);});
    // Restore index identity from a unique original name when a cloned scene
    // has no GLTFLoader association. Never guess across ambiguous names.
    if(sourceNodes){const named=new Map();for(const n of this._nodes.values()){const name=n.userData.name||n.name;if(!named.has(name))named.set(name,[]);named.get(name).push(n);}
      for(let i=0;i<sourceNodes.length;i++){if(this._nodeIndices.has(i))continue;const name=sourceNodes[i].name;const candidates=named.get(name);if(name&&candidates?.length===1&&sourceNodes.filter(x=>x.name===name).length===1)this._nodeIndices.set(i,candidates[0]);}}
    this.boneCount=this._nodes.size;
    // Some rigs join neck and head into one bone. Add projected attachment points only;
    // they do not modify the skeleton, skinning or any authored animation.
    const combined=[...this._nodes].find(([key])=>/head.*neck|neck.*head/i.test(key));
    if(combined && !this._nodes.has('Head')&&!this._nodes.has('Neck')){
      const n=combined[1],q=n.getWorldPosition(V()),h=Math.max(0,bounds.max.y-q.y);
      if(h>size.y*.06){const anchor=new T.Object3D();anchor.name='Head fit anchor';anchor.position.copy(n.worldToLocal(q.clone().add(V(0,h*.76,0))));n.add(anchor);n.updateMatrixWorld(true);this._nodes.set('Head',anchor);this._nodes.set('Neck',n);this.fitAnchors.push('Head','Neck');}
    }
    this.bones=[...this._nodes.keys()];this._center=mid;this._span=Math.max(size.y,Math.hypot(size.x,size.z)*.75,1e-6);this._dist=Math.max(size.length()*2,.01);
    // Determine source forward convention by the lateral shoulder axis.
    // Standard Z-forward rigs retain the generic prior framing. X-forward rigs
    // use a zero-pitch three-quarter side view and a registered floor.
    const L=this._nodes.get('Shoulder_L')||this._nodes.get('LeftUpperArm'),R=this._nodes.get('Shoulder_R')||this._nodes.get('RightUpperArm');
    const v=L&&R?L.getWorldPosition(V()).sub(R.getWorldPosition(V())):null;
    const sideView=!!v&&Math.abs(v.z)>Math.abs(v.x)*1.5;
    this.recommendedYaw=sideView?40:24;
    this.recommendedView={yaw:this.recommendedYaw,scale:1,pitch:sideView?0:3.43,groundFraction:sideView?270/288:null,pixelsPerUnit:null};
    if(sourceView&&typeof sourceView==='object'&&!Array.isArray(sourceView)){
      const valid=(key,min,max)=>typeof sourceView[key]==='number'&&Number.isFinite(sourceView[key])&&sourceView[key]>=min&&sourceView[key]<=max;
      if(valid('yaw',-360,360))this.recommendedView.yaw=sourceView.yaw;
      if(valid('pitch',-85,85))this.recommendedView.pitch=sourceView.pitch;
      if(valid('groundFraction',0,1))this.recommendedView.groundFraction=sourceView.groundFraction;
      if(valid('pixelsPerUnit',1e-8,1e12))this.recommendedView.pixelsPerUnit=sourceView.pixelsPerUnit;
    }
    this.recommendedYaw=this.recommendedView.yaw;
    this._groundY=bounds.min.y;this._frameMultiplier=sideView?288/252:1.40;
    this.setView(this.recommendedView);this._recommend();if(this.defaultClip)this.sample(this.defaultClip,0);
  }
  _addClip(clip,source){let base=clip.name||'Clip',name=base,i=1;while(this._actions.has(name))name=base+' • '+(++i);const a=this._mixer.clipAction(clip);a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;this._actions.set(name,a);this.clips.push({name,duration:clip.duration,source});return name;}
  _recommend(){
    const best=(a,rx)=>this.clips.find(x=>x.name.toLowerCase()===a)?.name||this.clips.find(x=>rx.test(x.name))?.name||'';
    this.preferredClips={
      idle:best('idle',/(?:^|\b)idle(?:\b|$)/i),
      walk:best('walk',/V4 natural gait candidate.*in place/i)||best('walk',/walk.*in place|gait.*in place|\bwalk\b/i),
      run:best('run',/run.*in place/i)||best('run',/\brun\b/i),
      jump:best('jump',/\bjump\b/i),
      attack:best('attack',/^unarmed\s*\|\s*punch$/i)||best('attack',/\battack\b|\bpunch\b|\bslash\b/i)
    };
    this.defaultClip=this.preferredClips.idle||this.preferredClips.walk||this.preferredClips.run||this.clips[0]?.name||'';
  }
  // Optional companion keyframes authored for this exact rig:
  // {name, tracks:[{node:original glTF node index or unique name, path,
  // times_s:[...seconds], values:[[...components],...]}]}
  async importAnimationTracks(file){
    if(!this.root)throw Error('Load the matching rig first.');
    const generation=this._generation;if(file?.size>4*1024*1024)throw Error('Track JSON is limited to 4 MiB.');
    const data=typeof file?.text==='function'?JSON.parse(await file.text()):file;
    if(generation!==this._generation)throw Error('The rig changed during import.');
    if(!data?.name||typeof data.name!=='string'||!Array.isArray(data.tracks)||!data.tracks.length)throw Error('Expected named animation with a nonempty tracks array.');
    const used=new Set(),tracks=[];
    for(const t of data.tracks){
      const n=Number.isInteger(t.node)?this._nodeIndices.get(t.node):typeof t.node==='string'?this._nodes.get(t.node):null;
      if(!n||!n.isBone)throw Error('Track targets an unsupported or missing joint: '+String(t.node));
      const props={translation:'position',rotation:'quaternion',scale:'scale'};const prop=props[t.path];
      if(!prop)throw Error('Unsupported track path: '+String(t.path));
      const key=n.uuid+'.'+prop;if(used.has(key))throw Error('Duplicate track for '+n.name+' '+prop);used.add(key);
      const ts=t.times_s,vs=t.values,dim=prop==='quaternion'?4:3;
      if(!Array.isArray(ts)||!Array.isArray(vs)||ts.length!==vs.length||!ts.length||!ts.every((v,i)=>Number.isFinite(v)&&v>=0&&(i===0||v>ts[i-1])))throw Error('Invalid sample times for '+n.name);
      if(!vs.every(v=>Array.isArray(v)&&v.length===dim&&v.every(Number.isFinite)))throw Error('Invalid sample values for '+n.name);
      const flat=vs.flat(),type=prop==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack;
      tracks.push(new type(key,ts,flat));
    }
    const clip=new T.AnimationClip(data.name,-1,tracks);
    if(clip.duration<=0)throw Error('Animation track duration must be positive.');const name=this._addClip(clip,'companion JSON');
    this._recommend();return name;
  }
  setHelperVisibility(name,visible){const node=this._helperEntries.get(name);if(!node)return false;node.visible=!!visible;return true;}
  setView({yaw=this.yaw,scale=this.scale,pitch=this.pitch,groundFraction=this.groundFraction,pixelsPerUnit=this.pixelsPerUnit}={}){
    if(Number.isFinite(yaw))this.yaw=yaw;if(Number.isFinite(scale))this.scale=T.MathUtils.clamp(scale,.2,5);
    if(Number.isFinite(pitch))this.pitch=T.MathUtils.clamp(pitch,-85,85);
    this.groundFraction=Number.isFinite(groundFraction)?T.MathUtils.clamp(groundFraction,0,1):null;
    this.pixelsPerUnit=Number.isFinite(pixelsPerUnit)&&pixelsPerUnit>0?pixelsPerUnit:null;
    if(!this._center)return;const cam=this.camera,aspect=this.canvas.width/Math.max(1,this.canvas.height),a=$rad(this.yaw),p=$rad(this.pitch||0);
    const height=(this.pixelsPerUnit?288/this.pixelsPerUnit:this._span*this._frameMultiplier)/this.scale;
    cam.left=-height*aspect*.5;cam.right=-cam.left;cam.top=height*.5;cam.bottom=-cam.top;cam.near=Math.max(this._dist/1000,1e-8);cam.far=this._dist*5;
    const target=this._center.clone();if(this.groundFraction!==null&&Math.abs(p)<1e-8)target.y=this._groundY+(this.groundFraction-.5)*height;
    cam.position.copy(target).add(V(Math.sin(a)*Math.cos(p)*this._dist,Math.sin(p)*this._dist,Math.cos(a)*Math.cos(p)*this._dist));cam.lookAt(target);cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
  }
  sample(clipName,time=0){const a=this._actions.get(clipName);if(!a)throw Error('No animation clip named '+clipName);
    if(this._current!==a){this._current?.stop();a.reset().play();this._current=a;}a.paused=true;a.time=T.MathUtils.clamp(Number.isFinite(time)?time:0,0,a.getClip().duration);this._mixer.update(0);this.root.updateMatrixWorld(true);return this;}
  project(name){const n=this._nodes.get(name);if(!n)return null;const p=n.getWorldPosition(V()).project(this.camera);return {x:(p.x+1)*this.canvas.width/2,y:(1-p.y)*this.canvas.height/2,z:p.z};}
  renderBase(ctx){if(!this.root)return;if(!this.renderer){this.renderer=new T.WebGLRenderer({canvas:this.canvas,alpha:true,antialias:false,preserveDrawingBuffer:true});this.renderer.setPixelRatio(1);this.renderer.setClearColor(0,0);this.renderer.outputColorSpace=T.SRGBColorSpace;}
    if(this._w!==this.canvas.width||this._h!==this.canvas.height){this._w=this.canvas.width;this._h=this.canvas.height;this.renderer.setSize(this._w,this._h,false);this.setView({});}
    this.renderer.render(this.scene,this.camera);if(ctx)ctx.drawImage(this.canvas,0,0,ctx.canvas.width,ctx.canvas.height);}
  dispose(){this._generation++;this._mixer?.stopAllAction();release(this.root);this.renderer?.dispose();this.root=null;}
}
