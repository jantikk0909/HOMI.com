/**
 * HOMMI — the supplied robot, rebuilt as a compact, reusable Three.js asset.
 * Coordinates: +Z is the face, Y is up; base rests at y=0, height ~7.
 * No renderer, DOM listeners, remote assets or independent animation loop.
 */
export function createRobot(THREE, { scale = 1 } = {}) {
  const root = new THREE.Group();
  root.name = 'HOMMI';
  root.scale.setScalar(Number.isFinite(scale) && scale > 0 ? scale : 1);
  const materials = {
    shell: new THREE.MeshPhysicalMaterial({color:0xe5e9ed, metalness:.14, roughness:.29, clearcoat:.7, clearcoatRoughness:.23}),
    grey: new THREE.MeshStandardMaterial({color:0x384250, metalness:.34, roughness:.4}),
    dark: new THREE.MeshStandardMaterial({color:0x171e28, metalness:.46, roughness:.35}),
    base: new THREE.MeshStandardMaterial({color:0x2c3541, metalness:.6, roughness:.38}),
    screen: new THREE.MeshPhysicalMaterial({color:0x071019, metalness:.23, roughness:.18, clearcoat:1, clearcoatRoughness:.1}),
    led: new THREE.MeshStandardMaterial({color:0x58bcf2, emissive:0x168cfa, emissiveIntensity:1.25, metalness:.15, roughness:.25}),
    ice: new THREE.MeshStandardMaterial({color:0xb2edff, emissive:0x3ec8ff, emissiveIntensity:1.1, metalness:.1, roughness:.23}),
    radar: new THREE.MeshStandardMaterial({color:0x9be6ff, emissive:0x29a8ff, emissiveIntensity:1.35, metalness:.12, roughness:.22}),
    voice: new THREE.MeshStandardMaterial({color:0x86dcff, emissive:0x1e96ff, emissiveIntensity:1.3, metalness:.14, roughness:.22}),
    sensors: new THREE.MeshStandardMaterial({color:0x66c7ff, emissive:0x168cfa, emissiveIntensity:1.25, metalness:.15, roughness:.25}),
    sos: new THREE.MeshStandardMaterial({color:0xc4f2ff, emissive:0x47ceff, emissiveIntensity:1.35, metalness:.1, roughness:.2}),
    mobility: new THREE.MeshStandardMaterial({color:0xa8e8ff, emissive:0x35beff, emissiveIntensity:1.15, metalness:.12, roughness:.23}),
    vent: new THREE.MeshStandardMaterial({color:0x202b39, metalness:.3, roughness:.5})
  };
  Object.entries(materials).forEach(([name, mat]) => mat.name = `hommi-${name}`);
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  const cylinder = new THREE.CylinderGeometry(1, 1, 1, 32);
  const lowSphere = new THREE.SphereGeometry(1, 8, 6);
  const superSphere = (power, width = 40, height = 26) => {
    const geometry = new THREE.SphereGeometry(1, width, height);
    const positions = geometry.attributes.position.array;
    for(let i=0; i<positions.length; i++) positions[i] = Math.sign(positions[i]) * Math.pow(Math.abs(positions[i]), power);
    geometry.computeVertexNormals();
    return geometry;
  };
  const headGeometry = superSphere(.55, 64, 40);
  const roundRect = superSphere(.4, 32, 20);
  const lathe = (points, start=0, length=Math.PI*2) => new THREE.LatheGeometry(points.map(([x,y])=>new THREE.Vector2(x,y)), 48, start, length);
  const torus = (radius, tube, arc=Math.PI*2) => new THREE.TorusGeometry(radius, tube, 8, 48, arc);
  function add(parent, geometry, material, {p=[0,0,0],s=[1,1,1],r=[0,0,0],name=''}={}) {
    const mesh = new THREE.Mesh(geometry, materials[material] || material);
    mesh.name = name;
    mesh.position.set(...p); mesh.scale.set(...s); mesh.rotation.set(...r);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }

  // The low, round mobility platform and its three front sensors.
  const base = new THREE.Group(); base.name='platform'; root.add(base);
  add(base,lathe([[0,0],[1.2,0],[1.5,.1],[1.65,.35],[1.67,.68],[0,.68]]),'base',{name:'lower-platform'});
  add(base,lathe([[1.67,.68],[1.6,.9],[1.4,1.12],[1.15,1.25],[0,1.27]]),'shell',{name:'platform-cap'});
  [-Math.PI/2+.38,Math.PI/2+.38].forEach(angle=>add(base,torus(1.665,.035,Math.PI-.76),'mobility',{p:[0,.6,0],r:[-Math.PI/2,0,angle],name:'platform-light'}));
  add(base,roundRect,'grey',{p:[0,.42,1.56],s:[.64,.24,.14],name:'front-sensor-array'});
  [-.33,0,.33].forEach(x=>{
    add(base,cylinder,'dark',{p:[x,.42,1.68],s:[.1,.08,.1],r:[Math.PI/2,0,0]});
    add(base,cylinder,'mobility',{p:[x,.42,1.725],s:[.025,.02,.025],r:[Math.PI/2,0,0]});
  });
  add(base,roundRect,'dark',{p:[0,.45,-1.56],s:[.52,.13,.14]});
  [[-.35,.06],[0,.18],[.35,.06]].forEach(([x,w])=>add(base,roundRect,'grey',{p:[x,.45,-1.69],s:[w,.04,.03]}));

  // The original tapered shell, grey side panels and small front indicators.
  const body = new THREE.Group(); body.name='body-pivot'; body.position.y=1.3; root.add(body);
  const bodyMesh = (geometry,material,options={}) => {
    const p=options.p || [0,0,0];
    return add(body,geometry,material,{...options,p:[p[0],p[1]-1.3,p[2]]});
  };
  bodyMesh(cylinder,'grey',{p:[0,1.32,0],s:[1.24,.16,1.24]});
  const profile=[[0,1.38],[1.18,1.38],[1.25,1.8],[1.23,2.5],[1.15,3.2],[1,3.8],[.75,4.2],[.45,4.42],[0,4.46]];
  bodyMesh(lathe(profile),'shell',{name:'tapered-shell'});
  const panels=profile.slice(1,7).map(([r,y])=>[r*1.015,y]);
  bodyMesh(lathe(panels,.85,Math.PI-1.7),'grey');
  bodyMesh(lathe(panels,Math.PI+.85,Math.PI-1.7),'grey');
  bodyMesh(lathe([[1.02,3.78],[.76,4.2],[.46,4.44],[.3,4.5]]),'grey');
  bodyMesh(roundRect,'grey',{p:[0,3.7,.98],s:[.24,.38,.12],r:[-.25,0,0]});
  bodyMesh(sphere,'dark',{p:[0,3.55,1.06],s:[.16,.2,.08],r:[-.25,0,0]});
  [[.1,.03],[.07,-.02],[.05,-.06]].forEach(([w,y])=>bodyMesh(roundRect,'sensors',{p:[0,3.55+y,1.13],s:[w,.012,.02],r:[-.25,0,0]}));
  bodyMesh(sphere,'sos',{p:[0,3.25,1.1],s:[.17,.2,.07],r:[-.2,0,0],name:'chest-light'});
  bodyMesh(torus(.22,.014),'sos',{p:[0,3.25,1.12],r:[-.2,0,0],name:'sos-ring'});
  bodyMesh(sphere,'dark',{p:[0,1.65,1.23],s:[.13,.2,.06]});
  [[.03,.06],[.05,0],[.07,-.06]].forEach(([w,y])=>bodyMesh(roundRect,'sensors',{p:[0,1.65+y,1.29],s:[w,.012,.02]}));
  bodyMesh(roundRect,'grey',{p:[0,3,-1.14],s:[.36,.9,.1],r:[.12,0,0]});
  bodyMesh(roundRect,'dark',{p:[0,3.45,-1.24],s:[.16,.3,.06],r:[.12,0,0]});
  bodyMesh(roundRect,'sensors',{p:[0,3.45,-1.3],s:[.03,.2,.02],r:[.12,0,0]});
  bodyMesh(sphere,'dark',{p:[0,2.45,-1.22],s:[.06,.06,.05]});
  const arms=[];
  [-1,1].forEach(k=>{
    const arm=new THREE.Group(); arm.name=k<0?'left-arm':'right-arm'; arm.position.set(k*1.38,2.9-1.3,.05); body.add(arm);
    add(arm,sphere,'shell',{p:[0,-.35,0],s:[.21,.92,.38],r:[0,0,k*.05]});
    add(arm,sphere,'grey',{p:[-k*.11,-.95,0],s:[.17,.55,.32],r:[0,0,-k*.12]});
    arms.push(arm);
  });
  bodyMesh(cylinder,'dark',{p:[0,4.6,0],s:[.52,.45,.52]});

  // Large rounded dark visor, white perimeter, blue circular ear modules.
  const head=new THREE.Group(); head.name='head-pivot'; head.position.set(0,4.62-1.3,0); body.add(head);
  const headMesh=(geometry,material,options={})=>{
    const p=options.p || [0,0,0];
    return add(head,geometry,material,{...options,p:[p[0],p[1]-4.62,p[2]]});
  };
  const hy=5.63;
  headMesh(headGeometry,'shell',{p:[0,hy,0],s:[1.5,1.27,1.32],name:'head-shell'});
  headMesh(headGeometry,'grey',{p:[0,hy,.04],s:[1.42,1.1,1.34],name:'visor-gasket'});
  headMesh(headGeometry,'screen',{p:[0,hy-.02,.07],s:[1.26,.92,1.35],name:'black-visor'});
  // Expressive visor eyes and subtle voice arc on the dark screen.
  const faceGroup=new THREE.Group(); faceGroup.position.set(0,hy-4.62,1.42); head.add(faceGroup);
  const eyeLeft=add(faceGroup,sphere,'voice',{p:[-.42,.06,0],s:[.12,.17,.04],name:'visor-eye-l'});
  const eyeRight=add(faceGroup,sphere,'voice',{p:[.42,.06,0],s:[.12,.17,.04],name:'visor-eye-r'});
  const voiceArc=add(faceGroup,torus(.16,.014,1.85),'voice',{p:[0,-.22,0],r:[0,0,-2.49],name:'visor-mouth'});
  headMesh(sphere,'grey',{p:[0,6.72,.72],s:[.76,.2,.46],r:[.35,0,0]});
  [-.33,0,.33].forEach((x,i)=>{
    const y=6.8+(i===1?.03:0);
    headMesh(cylinder,'dark',{p:[x,y,1.08],s:[.1,.08,.1],r:[Math.PI/2-.4,0,0]});
    headMesh(cylinder,'radar',{p:[x,y+.015,1.12],s:[.028,.022,.028],r:[Math.PI/2-.4,0,0]});
  });
  [-1,1].forEach(k=>{
    headMesh(cylinder,'dark',{p:[k*1.52,5.85,-.05],s:[.55,.32,.55],r:[0,0,Math.PI/2]});
    headMesh(torus(.4,.045),'voice',{p:[k*1.69,5.85,-.05],r:[0,Math.PI/2,0],name:'blue-ear-ring'});
    headMesh(cylinder,'grey',{p:[k*1.68,5.85,-.05],s:[.35,.04,.35],r:[0,0,Math.PI/2]});
    headMesh(lowSphere,'dark',{p:[k*1.71,5.85,-.05],s:[.04,.04,.04]});
    headMesh(torus(.66,.07,1.3),'dark',{p:[k*1.6,5.85,-.05],r:[0,Math.PI/2,.4]});
  });
  headMesh(roundRect,'grey',{p:[0,6.72,-.78],s:[.62,.16,.3],r:[-.35,0,0]});
  headMesh(roundRect,'dark',{p:[0,6.77,-.92],s:[.48,.08,.2],r:[-.35,0,0]});
  const vents=[];
  for(let y=-.55;y<=.551;y+=.11) for(let x=-.48;x<=.481;x+=.12){
    const d=Math.abs(x)/.5+Math.abs(y)/.58; if(d>1.01)continue;
    const X=x/1.5,Y=(y+.02)/1.27;
    const z=-1.32*Math.pow(Math.max(0,1-Math.pow(Math.abs(X),2/.55)-Math.pow(Math.abs(Y),2/.55)),.55/2);
    vents.push({x,y:hy+.02+y-4.62,z,s:.028+.02*(1-d)});
  }
  const grille=new THREE.InstancedMesh(lowSphere,materials.vent,vents.length);
  const dummy=new THREE.Object3D();
  vents.forEach((v,i)=>{dummy.position.set(v.x,v.y,v.z);dummy.scale.setScalar(v.s);dummy.updateMatrix();grille.setMatrixAt(i,dummy.matrix);});
  grille.name='speaker-grille'; head.add(grille);

  // 3D anchor nodes for subsystem hotspots and holographic scanner ring.
  const makeAnchor=(parent,x,y,z)=>{const node=new THREE.Object3D();node.position.set(x,y,z);parent.add(node);return node;};
  const anchors={
    health:makeAnchor(head,0,6.82-4.62,1.16),
    understands:makeAnchor(head,1.58,5.85-4.62,.25),
    sos:makeAnchor(body,.28,3.28-1.3,1.16),
    controls:makeAnchor(body,-.32,1.72-1.3,1.28),
    helps:makeAnchor(base,.72,.52,1.58)
  };
  const focusRingMat=new THREE.MeshBasicMaterial({color:0x7de1ff,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false});
  const focusRing=new THREE.Mesh(new THREE.RingGeometry(.38,.425,48),focusRingMat);
  const focusOuterMat=new THREE.MeshBasicMaterial({color:0x5489ff,transparent:true,opacity:0,side:THREE.DoubleSide,depthWrite:false});
  const focusOuter=new THREE.Mesh(new THREE.RingGeometry(.52,.535,48),focusOuterMat);
  focusRing.add(focusOuter);
  root.add(focusRing);
  const anchorLocal={
    health:[0,6.82,1.22],
    understands:[1.58,5.85,.25],
    sos:[0,3.25,1.18],
    controls:[0,1.68,1.32],
    helps:[0,.52,1.68]
  };
  const partMap={health:'radar',understands:'voice',controls:'sensors',sos:'sos',helps:'mobility'};

  let previousTime=null, energy=0, smoothedLookX=0, smoothedLookY=0, focusBlend=0;
  const partEnergy={radar:0,voice:0,sensors:0,sos:0,mobility:0};
  const clamp=(v,min,max)=>Math.min(max,Math.max(min,Number.isFinite(v)?v:0));
  function update(time,{activity=0,lookX=0,lookY=0,mode='idle',highlight=null}={}) {
    const t=Number.isFinite(time)?time:0;
    const dt=previousTime===null?1/60:clamp(t-previousTime,0,.1); previousTime=t;
    const ease=1-Math.exp(-dt*5);
    energy+=(clamp(activity,0,1)-energy)*ease;
    smoothedLookX+=(clamp(lookX,-1,1)-smoothedLookX)*ease;
    smoothedLookY+=(clamp(lookY,-1,1)-smoothedLookY)*ease;
    const greeting=mode==='greeting'||mode==='hello'||mode==='welcome'||highlight==='understands';
    const wave=greeting?Math.sin(t*3.1)*.11:0;
    body.rotation.z=Math.sin(t*.85)*.009+energy*Math.sin(t*1.65)*.012;
    body.rotation.x=Math.sin(t*.65)*.006;
    head.rotation.y=smoothedLookX*.28+Math.sin(t*.53)*.045+wave;
    head.rotation.x=smoothedLookY*.18+Math.sin(t*.72)*.018+(greeting?Math.sin(t*3.1)*.035:0);
    head.rotation.z=Math.sin(t*.61)*.018+(greeting?-.04:0);
    arms[0].rotation.z=greeting?-.12+Math.sin(t*3.1)*.08:Math.sin(t*.81)*.012;
    arms[1].rotation.z=Math.sin(t*.81+1.3)*.012;
    // Subtle visor eye tracking and natural blink.
    const blinkCycle=(t*.27)%1;
    const blink=blinkCycle>.96?Math.max(.08,1-Math.sin((blinkCycle-.96)/.04*Math.PI)):1;
    const eyeBoost=1+partEnergy.voice*.18;
    eyeLeft.scale.y=.17*blink*eyeBoost;
    eyeRight.scale.y=.17*blink*eyeBoost;
    faceGroup.position.x=smoothedLookX*.09;
    faceGroup.position.y=(hy-4.62)+smoothedLookY*.06;
    voiceArc.scale.setScalar(1+partEnergy.voice*(.15+.08*Math.sin(t*6.5)));
    const pulse=.08*Math.sin(t*1.6)+energy*(.24+.1*Math.sin(t*5));
    materials.led.emissiveIntensity=1.18+pulse;
    materials.ice.emissiveIntensity=1.02+pulse*.8;
    const activeMat=highlight?partMap[highlight]:null;
    Object.keys(partEnergy).forEach(key=>{
      const targetVal=activeMat===key?1:activeMat?-.25:0;
      partEnergy[key]+=(targetVal-partEnergy[key])*ease;
    });
    const shimmer=.28+.18*Math.sin(t*4.4);
    materials.radar.emissiveIntensity=clamp(1.3+pulse+partEnergy.radar*(1.7+shimmer),.45,3.4);
    materials.voice.emissiveIntensity=clamp(1.25+pulse+partEnergy.voice*(1.6+shimmer),.45,3.3);
    materials.sensors.emissiveIntensity=clamp(1.2+pulse+partEnergy.sensors*(1.7+shimmer),.45,3.3);
    materials.sos.emissiveIntensity=clamp(1.3+pulse+partEnergy.sos*(1.85+shimmer),.45,3.5);
    materials.mobility.emissiveIntensity=clamp(1.12+pulse*.85+partEnergy.mobility*(1.65+shimmer),.45,3.2);
    // Update holographic focus ring.
    const hasFocus=Boolean(highlight&&anchorLocal[highlight]);
    focusBlend+=((hasFocus?1:0)-focusBlend)*ease;
    if(hasFocus){
      const [fx,fy,fz]=anchorLocal[highlight];
      focusRing.position.x+=(fx-focusRing.position.x)*ease*1.4;
      focusRing.position.y+=(fy-focusRing.position.y)*ease*1.4;
      focusRing.position.z+=(fz-focusRing.position.z)*ease*1.4;
    }
    focusRing.scale.setScalar(.88+focusBlend*.18+Math.sin(t*3.2)*.05);
    focusOuter.rotation.z=t*.9;
    focusRingMat.opacity=focusBlend*(.52+.18*Math.sin(t*4));
    focusOuterMat.opacity=focusBlend*.28;
  }
  root.userData.asset='HOMMI supplied design';
  root.userData.front='+Z';
  root.userData.height=7.08;
  update(0);
  return {root,update,anchors};
}
