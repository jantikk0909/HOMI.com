import * as THREE from "./lib/three/three.module.js";
import {createRobot} from "./robot.js";

export function createSenseScene({hero,anatomy,room,onHotspotProject=()=>{},onReady=()=>{},onError=()=>{}}){
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mobile=matchMedia("(pointer:coarse)").matches||innerWidth<700;
  let renderer;
  try{renderer=new THREE.WebGLRenderer({alpha:true,antialias:!mobile,powerPreference:"high-performance"});}
  catch(error){onError(error);return null;}
  const canvas=renderer.domElement;canvas.className="scene-canvas";canvas.setAttribute("aria-hidden","true");document.body.append(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.25:1.5));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;renderer.autoClear=false;
  const heroScene=new THREE.Scene(),roomScene=new THREE.Scene();
  const heroCamera=new THREE.PerspectiveCamera(31,1,.1,90),anatomyCamera=new THREE.PerspectiveCamera(30,1,.1,90),roomCamera=new THREE.PerspectiveCamera(32,1,.1,100);
  heroCamera.position.set(7,2.3,15);heroCamera.lookAt(0,0,0);
  anatomyCamera.position.set(6.2,1.8,14.2);anatomyCamera.lookAt(0,.15,0);
  roomCamera.position.set(8.4,7.8,9.6);roomCamera.lookAt(0,.8,0);
  function light(scene){scene.add(new THREE.HemisphereLight(0xc0dfff,0x10203a,2.1));const key=new THREE.DirectionalLight(0xeaf6ff,3.4);key.position.set(4,8,6);scene.add(key);const rim=new THREE.DirectionalLight(0x509fff,3.5);rim.position.set(-5,4,-4);scene.add(rim);const fill=new THREE.PointLight(0x75dfff,12,25,2);fill.position.set(3,1,3);scene.add(fill);}
  light(heroScene);light(roomScene);
  const heroRobot=createRobot(THREE);heroRobot.root.position.set(0,-3.2,0);heroRobot.root.rotation.y=-.25;heroScene.add(heroRobot.root);
  const heroRing=new THREE.Mesh(new THREE.TorusGeometry(3.8,.012,6,120),new THREE.MeshBasicMaterial({color:0x4c97fa,transparent:true,opacity:.25}));heroRing.rotation.x=.58;heroRing.rotation.y=.45;heroRing.position.set(0,-.2,-1.8);heroScene.add(heroRing);
  const heroRing2=new THREE.Mesh(new THREE.TorusGeometry(3.25,.008,6,100),new THREE.MeshBasicMaterial({color:0x7edfff,transparent:true,opacity:.12}));heroRing2.rotation.set(1.2,.5,.3);heroRing2.position.set(0,0,-1.6);heroScene.add(heroRing2);
  const heroPedestalRing=new THREE.Mesh(new THREE.RingGeometry(1.85,1.89,96),new THREE.MeshBasicMaterial({color:0x75d9ff,transparent:true,opacity:.22,side:THREE.DoubleSide,depthWrite:false}));heroPedestalRing.rotation.x=-Math.PI/2;heroPedestalRing.position.set(0,-3.19,0);heroScene.add(heroPedestalRing);
  const heroScanWave=new THREE.Mesh(new THREE.RingGeometry(1.7,1.76,96),new THREE.MeshBasicMaterial({color:0x7de1ff,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false}));heroScanWave.rotation.x=-Math.PI/2;heroScanWave.position.set(0,-3.18,0);heroScene.add(heroScanWave);
  const world=new THREE.Group();roomScene.add(world);
  const material=(color,roughness=.5,metalness=.12)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const floorMat=material(0x172536,.52,.3),wallMat=material(0x213044,.7,.06),furnitureMat=material(0x334255,.85,.03),softMat=material(0x47566b,.95,.02),metalMat=material(0x52677c,.37,.6),blackMat=material(0x0e1927,.8,.1);
  const glowMat=new THREE.MeshBasicMaterial({color:0x71d9ff,transparent:true,opacity:.8});
  const floors=[],walls=[],furniture=new THREE.Group();world.add(furniture);
  function box(w,h,d,mat,x,y,z,parent=world){const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;}
  const base=box(7.8,.3,5.8,blackMat,0,-.13,0);base.name="platform";
  const floor=box(7.5,.13,5.5,floorMat,0,.075,0);floors.push(floor);
  const floorEdge=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(7.8,.3,5.8)),new THREE.LineBasicMaterial({color:0x5487b8,transparent:true,opacity:.38}));floorEdge.position.copy(base.position);world.add(floorEdge);
  const grid=new THREE.GridHelper(7.4,22,0x5782ad,0x32506d);grid.position.y=.147;grid.scale.z=.74;grid.material.transparent=true;grid.material.opacity=.19;world.add(grid);
  walls.push(box(7.5,2.5,.13,wallMat,0,1.45,-2.73));walls.push(box(.13,2.5,5.5,wallMat,-3.73,1.45,0));
  box(7.5,.035,.04,glowMat,0,2.71,-2.64);box(.035,.035,5.5,glowMat,-3.64,2.71,0);
  box(7.55,.055,.14,metalMat,0,.2,-2.68);box(.14,.055,5.5,metalMat,-3.68,.2,0);
  // Window and architectural detail create depth without any downloaded imagery.
  box(2.85,1.48,.07,blackMat,.3,1.65,-2.63);
  const windowMat=new THREE.MeshBasicMaterial({color:0x276398,transparent:true,opacity:.48});box(2.65,1.3,.075,windowMat,.3,1.65,-2.58);
  for(let i=0;i<6;i++)box(.023,1.28,.08,metalMat,-.91+i*.48,1.65,-2.5);
  box(2.85,.04,.25,metalMat,.3,.92,-2.5);
  const living=new THREE.Group(),bedroom=new THREE.Group(),office=new THREE.Group();furniture.add(living,bedroom,office);
  // Living-room illustration.
  box(3.15,.35,1.15,blackMat,.65,.38,-1.6,living);box(3.2,.68,.32,furnitureMat,.65,.94,-2.02,living);
  for(let i=0;i<3;i++){box(.9,.27,.86,softMat,-.35+i*.96,.68,-1.48,living);box(.86,.5,.15,softMat,-.35+i*.96,1.0,-1.8,living);}
  box(.23,.55,1.16,furnitureMat,-.94,.79,-1.55,living);box(.23,.55,1.16,furnitureMat,2.24,.79,-1.55,living);
  const table=new THREE.Mesh(new THREE.CylinderGeometry(.74,.74,.07,32),metalMat);table.position.set(.55,.61,.12);living.add(table);const pedestal=new THREE.Mesh(new THREE.CylinderGeometry(.1,.18,.45,16),blackMat);pedestal.position.set(.55,.35,.12);living.add(pedestal);
  const book=box(.38,.045,.28,material(0x8ab5ca),.63,.67,.1,living);book.rotation.y=.3;
  // Bedroom / workspace themes use the same measured link, never invented sensors.
  box(2.4,.35,3.3,blackMat,.4,.4,-.5,bedroom);box(2.35,.25,3.2,softMat,.4,.67,-.5,bedroom);box(2.48,1.02,.2,furnitureMat,.4,.86,-2.12,bedroom);
  box(2.34,.09,1.9,material(0x294d70),.4,.85,.08,bedroom);box(.9,.17,.54,material(0x9babbc),-.18,.88,-1.54,bedroom);box(.9,.17,.54,material(0x9babbc),.96,.88,-1.54,bedroom);
  box(2.9,.12,1.25,metalMat,.4,1.25,-1.65,office);for(const x of [-.85,1.65])box(.08,1.12,.95,blackMat,x,.66,-1.65,office);
  box(1.1,.75,.08,blackMat,.4,1.8,-1.94,office);box(.95,.61,.09,material(0x2b6c9b),.4,1.8,-1.88,office);box(.08,.32,.15,metalMat,.4,1.39,-1.94,office);box(.72,.1,.65,furnitureMat,.4,.84,-.38,office);box(.72,.7,.11,furnitureMat,.4,1.16,-.69,office);
  // Plant, lamp and textile remain restrained and entirely within the blue-grey palette.
  const pot=new THREE.Mesh(new THREE.CylinderGeometry(.25,.2,.42,20),material(0x536477));pot.position.set(-2.7,.37,-1.75);world.add(pot);
  const stemMat=material(0x31566b);for(let i=0;i<7;i++){const leaf=new THREE.Mesh(new THREE.SphereGeometry(.25,12,8),stemMat);leaf.scale.set(.24,2.0,.7);leaf.position.set(-2.7+Math.sin(i*2.4)*.13,.8+(i%3)*.12,-1.75+Math.cos(i*2.4)*.13);leaf.rotation.z=Math.sin(i)*.55;world.add(leaf);}
  const lampStand=new THREE.Mesh(new THREE.CylinderGeometry(.028,.035,1.9,12),metalMat);lampStand.position.set(2.9,1.13,-1.7);world.add(lampStand);const lampShade=new THREE.Mesh(new THREE.ConeGeometry(.29,.45,24,1,true),new THREE.MeshStandardMaterial({color:0x7893ad,roughness:.6,side:THREE.DoubleSide}));lampShade.position.set(2.9,2.2,-1.7);world.add(lampShade);
  const rug=new THREE.Mesh(new THREE.PlaneGeometry(3.5,2),new THREE.MeshStandardMaterial({color:0x223951,roughness:1,transparent:true,opacity:.8}));rug.rotation.x=-Math.PI/2;rug.position.set(.3,.148,.9);world.add(rug);
  const roomRobot=createRobot(THREE,{scale:.30});roomRobot.root.position.set(-2.15,.15,1.1);roomRobot.root.rotation.y=.3;world.add(roomRobot.root);
  const waveRings=[];for(let i=0;i<3;i++){const wave=new THREE.Mesh(new THREE.RingGeometry(.99,1.015,96),new THREE.MeshBasicMaterial({color:0x64cfff,transparent:true,opacity:.13,side:THREE.DoubleSide,depthWrite:false}));wave.rotation.x=-Math.PI/2;wave.position.set(-1.6,.16,.9);world.add(wave);waveRings.push(wave);}
  const halo=new THREE.Mesh(new THREE.CircleGeometry(.9,48),new THREE.MeshBasicMaterial({color:0x559eff,transparent:true,opacity:.13,depthWrite:false}));halo.rotation.x=-Math.PI/2;halo.position.set(-2.15,.151,1.1);world.add(halo);
  const person=new THREE.Group(),bodyMat=new THREE.MeshBasicMaterial({color:0x88e0ff,transparent:true,opacity:.55,wireframe:true});
  const head=new THREE.Mesh(new THREE.SphereGeometry(.17,12,10),bodyMat);head.position.y=1.63;person.add(head);
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.18,.42,4,10),bodyMat);torso.position.y=1.08;person.add(torso);
  const legs=[];for(const k of [-1,1]){const pivot=new THREE.Group();pivot.position.set(k*.12,.85,0);const limb=new THREE.Mesh(new THREE.CapsuleGeometry(.06,.55,4,8),bodyMat);limb.position.y=-.34;pivot.add(limb);person.add(pivot);legs.push(pivot);const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.055,.43,4,8),bodyMat);arm.position.set(k*.28,1.07,0);arm.rotation.z=k*.16;person.add(arm);}
  person.position.set(.5,.17,1.3);person.visible=false;world.add(person);
  const particlesCount=mobile?140:420,positions=new Float32Array(particlesCount*3),seed=(i)=>{const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x);};
  for(let i=0;i<particlesCount;i++)positions.set([(seed(i*3)-.5)*7.2,.3+seed(i*3+1)*3.1,(seed(i*3+2)-.5)*5.2],i*3);
  const particleGeometry=new THREE.BufferGeometry();particleGeometry.setAttribute("position",new THREE.BufferAttribute(positions,3));const particleMat=new THREE.PointsMaterial({color:0x75cfff,size:.025,transparent:true,opacity:.35,depthWrite:false,blending:THREE.AdditiveBlending});const particles=new THREE.Points(particleGeometry,particleMat);world.add(particles);
  const target={activity:0,connected:false,angle:0,anatomyYaw:0,roomType:"living",linking:0,lookX:0,lookY:0,highlight:null};let activity=0,angle=0,anatomyYaw=0,time=0,speed=1,paused=false,visibleHero=true,visibleAnatomy=false,visibleRoom=false,running=false,linkStart=-10;
  const anatomyPresets={
    all:{pos:[6.2,1.8,14.2],look:[0,.15,0],yaw:-.24},
    health:{pos:[2.1,3.3,8.8],look:[0,2.75,.35],yaw:-.12},
    understands:{pos:[4.5,2.45,8.4],look:[.3,2.15,.15],yaw:-.46},
    sos:{pos:[2.3,.5,8.6],look:[0,0,.4],yaw:-.14},
    controls:{pos:[-3.1,-.35,9.0],look:[0,-.85,.4],yaw:.22},
    helps:{pos:[3.6,-1.1,9.4],look:[0,-2.15,.35],yaw:-.3}
  };
  const camPos=new THREE.Vector3(6.2,1.8,14.2),camLook=new THREE.Vector3(0,.15,0),projVec=new THREE.Vector3();
  const timer=new THREE.Timer();timer.connect(document);
  const views=[{element:hero,scene:heroScene,camera:heroCamera,key:"hero"},...(anatomy?[{element:anatomy,scene:heroScene,camera:anatomyCamera,key:"anatomy"}]:[]),{element:room,scene:roomScene,camera:roomCamera,key:"room"}];
  const size=()=>{renderer.setSize(innerWidth,innerHeight,false);draw();};
  function projectAnchors(camera){
    const out={};
    if(!heroRobot.anchors)return out;
    for(const [key,node]of Object.entries(heroRobot.anchors)){
      node.getWorldPosition(projVec);
      projVec.project(camera);
      out[key]={x:projVec.x*.5+.5,y:-projVec.y*.5+.5};
    }
    return out;
  }
  function renderView(view){const r=view.element.getBoundingClientRect();if(r.bottom<=0||r.top>=innerHeight||r.right<=0||r.width<=0||r.height<=0)return false;view.camera.aspect=r.width/r.height;view.camera.updateProjectionMatrix();renderer.setViewport(r.left,innerHeight-r.bottom,r.width,r.height);renderer.setScissor(Math.max(0,r.left),innerHeight-Math.min(innerHeight,r.bottom),Math.min(innerWidth,r.right)-Math.max(0,r.left),Math.min(innerHeight,r.bottom)-Math.max(0,r.top));renderer.render(view.scene,view.camera);return true;}
  function draw(){renderer.setScissorTest(false);renderer.setClearColor(0x000000,0);renderer.clear();renderer.setScissorTest(true);let heroDrawn=false,anatomyDrawn=false;for(const v of views){const drawn=renderView(v);if(drawn&&v.key==="hero")heroDrawn=true;if(drawn&&v.key==="anatomy")anatomyDrawn=true;}if(heroDrawn||anatomyDrawn){heroRobot.root.updateMatrixWorld();onHotspotProject({hero:heroDrawn?projectAnchors(heroCamera):null,anatomy:anatomyDrawn?projectAnchors(anatomyCamera):null});}}
  function pose(dt){const blend=1-Math.exp(-dt*4.5);activity+=(target.activity-activity)*blend;angle+=(target.angle-angle)*blend;anatomyYaw+=(target.anatomyYaw-anatomyYaw)*blend;
    const preset=anatomyPresets[target.highlight]||anatomyPresets.all;
    camPos.x+=(preset.pos[0]-camPos.x)*blend;camPos.y+=(preset.pos[1]-camPos.y)*blend;camPos.z+=(preset.pos[2]-camPos.z)*blend;
    camLook.x+=(preset.look[0]-camLook.x)*blend;camLook.y+=(preset.look[1]-camLook.y)*blend;camLook.z+=(preset.look[2]-camLook.z)*blend;
    anatomyCamera.position.copy(camPos);anatomyCamera.lookAt(camLook);
    heroRobot.update(reduced?0:time,{activity,lookX:target.lookX*.4,lookY:target.lookY*.25,mode:"idle",highlight:target.highlight});
    const baseYaw=(target.highlight?preset.yaw:-.27)+anatomyYaw;
    heroRobot.root.rotation.y=baseYaw+(reduced?0:Math.sin(time*.18)*(target.highlight?.03:.07));
    heroRobot.root.position.y=-3.2+(reduced?0:Math.sin(time*.65)*.045);
    heroRing.rotation.z=time*.025;heroRing2.rotation.z=-time*.019;
    const scanPhase=(time*.45)%1;heroScanWave.scale.setScalar(.8+scanPhase*1.4);heroScanWave.material.opacity=(1-scanPhase)*(target.highlight?.28:.08);
    roomRobot.update(reduced?0:time,{activity,lookX:-.1,lookY:.04,mode:time-linkStart<2?"greeting":"idle"});world.rotation.y=angle;
    living.visible=target.roomType==="living";bedroom.visible=target.roomType==="bedroom";office.visible=target.roomType==="office";
    const linking=Math.max(0,1-(time-linkStart)/1.4);walls.forEach((mesh,i)=>{mesh.scale.y=1-linking*.68;mesh.position.y=1.45-linking*.85;});
    person.visible=target.connected;bodyMat.opacity=.25+activity*.35;person.position.x=.5+Math.sin(time*1.1)*activity*.65;person.position.z=1.15+Math.cos(time*.8)*activity*.38;legs[0].rotation.x=Math.sin(time*4)*activity*.45;legs[1].rotation.x=-Math.sin(time*4)*activity*.45;
    for(let i=0;i<waveRings.length;i++){const phase=(time*.22+i/3)%1;waveRings[i].scale.setScalar(.3+phase*2.5);waveRings[i].material.opacity=(1-phase)*(.04+activity*.24)+(linking*.12);}
    halo.material.opacity=.08+activity*.15;particles.rotation.y=time*.008;particleMat.opacity=.14+activity*.25;
  }
  function frame(ts){timer.update(ts);const dt=Math.max(0,Math.min(timer.getDelta(),.05))*speed;time+=dt;pose(dt);draw();}
  function updateLoop(){const should=!document.hidden&&(visibleHero||visibleAnatomy||visibleRoom)&&!paused&&!reduced;if(should&&!running){running=true;renderer.setAnimationLoop(frame);}else if(!should&&running){running=false;renderer.setAnimationLoop(null);draw();}else if(!should){pose(1);draw();}}
  const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.target===hero)visibleHero=entry.isIntersecting;else if(entry.target===anatomy)visibleAnatomy=entry.isIntersecting;else visibleRoom=entry.isIntersecting;}updateLoop();},{rootMargin:"80px"});observer.observe(hero);if(anatomy)observer.observe(anatomy);observer.observe(room);
  const resizeObserver=new ResizeObserver(()=>{if(reduced||paused)draw();});resizeObserver.observe(hero);if(anatomy)resizeObserver.observe(anatomy);resizeObserver.observe(room);
  let staticDraw=0;
  const redrawAfterScroll=()=>{if((reduced||paused)&&!staticDraw)staticDraw=requestAnimationFrame(()=>{staticDraw=0;draw();});};
  addEventListener("scroll",redrawAfterScroll,{passive:true});
  addEventListener("resize",size);document.addEventListener("visibilitychange",updateLoop);
  const pointer=event=>{const r=event.currentTarget.getBoundingClientRect();target.lookX=(event.clientX-r.left)/r.width*2-1;target.lookY=1-(event.clientY-r.top)/r.height*2;};if(!mobile){hero.addEventListener("pointermove",pointer);if(anatomy)anatomy.addEventListener("pointermove",pointer);}
  let drag=false,lastX=0;room.addEventListener("pointerdown",event=>{if(event.pointerType!=="mouse")return;drag=true;lastX=event.clientX;room.setPointerCapture(event.pointerId);});room.addEventListener("pointermove",event=>{if(drag){target.angle+=(event.clientX-lastX)*.006;lastX=event.clientX;if(paused||reduced){angle=target.angle;pose(1);draw();}}});room.addEventListener("pointerup",()=>drag=false);room.addEventListener("pointercancel",()=>drag=false);
  if(anatomy){let aDrag=false,aLastX=0;anatomy.addEventListener("pointerdown",event=>{if(event.pointerType!=="mouse"||event.target.closest("button,a"))return;aDrag=true;aLastX=event.clientX;anatomy.setPointerCapture(event.pointerId);});anatomy.addEventListener("pointermove",event=>{if(aDrag){target.anatomyYaw+=(event.clientX-aLastX)*.007;aLastX=event.clientX;if(paused||reduced){anatomyYaw=target.anatomyYaw;pose(1);draw();}}});anatomy.addEventListener("pointerup",()=>aDrag=false);anatomy.addEventListener("pointercancel",()=>aDrag=false);}
  canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();running=false;renderer.setAnimationLoop(null);onError(Error("WebGL context lost"));});
  size();pose(1);draw();updateLoop();onReady();
  function captureRoom(type){
    const width=512,height=330,previousType=target.roomType,previousAngle=world.rotation.y,previousAspect=roomCamera.aspect;
    const buffer=new THREE.WebGLRenderTarget(width,height);buffer.texture.colorSpace=THREE.SRGBColorSpace;
    target.roomType=type;living.visible=type==="living";bedroom.visible=type==="bedroom";office.visible=type==="office";world.rotation.y=0;roomCamera.aspect=width/height;roomCamera.updateProjectionMatrix();
    renderer.setRenderTarget(buffer);renderer.setScissorTest(false);renderer.setViewport(0,0,width,height);renderer.setClearColor(0x0d1724,1);renderer.clear();renderer.render(roomScene,roomCamera);
    const pixels=new Uint8Array(width*height*4);renderer.readRenderTargetPixels(buffer,0,0,width,height,pixels);
    const output=document.createElement("canvas");output.width=width;output.height=height;const context=output.getContext("2d"),image=context.createImageData(width,height);
    for(let y=0;y<height;y++)image.data.set(pixels.subarray((height-y-1)*width*4,(height-y)*width*4),y*width*4);context.putImageData(image,0,0);
    renderer.setRenderTarget(null);buffer.dispose();target.roomType=previousType;world.rotation.y=previousAngle;roomCamera.aspect=previousAspect;roomCamera.updateProjectionMatrix();pose(0);draw();return output.toDataURL("image/png");
  }
  const api={setActivity(level,connected){target.activity=Math.max(0,Math.min(1,level||0));target.connected=connected;if(reduced||paused){activity=target.activity;pose(1);draw();}},setHighlight(part){target.highlight=part||null;target.anatomyYaw=0;if(reduced||paused){anatomyYaw=0;pose(1);draw();}},rotateAnatomy(){target.anatomyYaw+=Math.PI/2;if(reduced||paused){anatomyYaw=target.anatomyYaw;pose(1);draw();}},setRoom(type){target.roomType=type;pose(1);draw();},captureRoom,connect(){linkStart=time;target.angle=0;pose(1);draw();},rotate(){target.angle+=Math.PI/2;if(reduced||paused){angle=target.angle;pose(1);draw();}},pause(value){paused=value;updateLoop();},slow(value){speed=value ? .18 : 1;},getInfo(){return {triangles:renderer.info.render.triangles,calls:renderer.info.render.calls,time,paused,speed,webgl:true,visibleHero,visibleAnatomy,visibleRoom,highlight:target.highlight};},dispose(){observer.disconnect();resizeObserver.disconnect();removeEventListener("scroll",redrawAfterScroll);removeEventListener("resize",size);document.removeEventListener("visibilitychange",updateLoop);cancelAnimationFrame(staticDraw);renderer.setAnimationLoop(null);timer.dispose();renderer.dispose();canvas.remove();}};
  return api;
}
