import React,{useEffect,useMemo,useRef,useState}from"react";
import * as THREE from"three";
import "./small-bodies-3d.css";

const ASTEROIDS=[
 {id:"ceres",name:"1 Ceres",kind:"Dwarf planet / asteroid",diameter:"~939 km",description:"Largest body in the main asteroid belt. NASA Dawn mission target.",a:2.77,e:.076,color:"#b8a99b"},
 {id:"vesta",name:"4 Vesta",kind:"Asteroid",diameter:"~525 km",description:"Differentiated protoplanet with a large impact basin; Dawn mission target.",a:2.36,e:.089,color:"#d5b99b"},
 {id:"eros",name:"433 Eros",kind:"Near-Earth asteroid",diameter:"~16.8 km",description:"An elongated near-Earth asteroid visited by NASA's NEAR Shoemaker.",a:1.46,e:.223,color:"#b58d70"},
 {id:"bennu",name:"101955 Bennu",kind:"Near-Earth asteroid",diameter:"~490 m",description:"Carbon-rich near-Earth asteroid sampled by NASA OSIRIS-REx.",a:1.13,e:.204,color:"#9c8b7a"},
 {id:"apophis",name:"99942 Apophis",kind:"Near-Earth asteroid",diameter:"~340 m",description:"Near-Earth asteroid with a well-studied close approach in 2029.",a:.92,e:.191,color:"#b6a28d"}
];
const SHOWERS=[
 {id:"perseids",name:"Perseids",peak:"12–13 August",parent:"Comet 109P/Swift–Tuttle",radiant:"Perseus",rate:"Up to ~100 meteors/hour under ideal conditions",color:"#8ee8ff",direction:[.25,.78,-.55]},
 {id:"geminids",name:"Geminids",peak:"13–14 December",parent:"Asteroid 3200 Phaethon",radiant:"Gemini",rate:"Up to ~120 meteors/hour under ideal conditions",color:"#ffd38c",direction:[-.48,.65,.58]},
 {id:"leonids",name:"Leonids",peak:"17–18 November",parent:"Comet 55P/Tempel–Tuttle",radiant:"Leo",rate:"Highly variable; occasional storms",color:"#bca8ff",direction:[.68,.42,-.48]},
 {id:"quadrantids",name:"Quadrantids",peak:"3–4 January",parent:"Asteroid 2003 EH1 (likely)",radiant:"Boötes",rate:"Up to ~120/hour in a short peak",color:"#9dffc5",direction:[-.68,.54,-.42]},
 {id:"eta-aquariids",name:"Eta Aquariids",peak:"5–6 May",parent:"Comet 1P/Halley",radiant:"Aquarius",rate:"Often stronger in the Southern Hemisphere",color:"#8ecbff",direction:[.45,.35,.82]},
 {id:"orionids",name:"Orionids",peak:"21–22 October",parent:"Comet 1P/Halley",radiant:"Orion",rate:"Usually around 20/hour under ideal conditions",color:"#ffad91",direction:[-.25,.7,-.72]},
 {id:"lyrids",name:"Lyrids",peak:"21–22 April",parent:"Comet C/1861 G1 Thatcher",radiant:"Lyra",rate:"Usually around 18/hour under ideal conditions",color:"#d7a8ff",direction:[.72,.56,.22]}
];
const fmt=(x,n=2)=>Number.isFinite(Number(x))?Number(x).toFixed(n):"Not available";

function Scene3D({mode,selected,playing,onError}){
 const host=useRef(null),control=useRef(null);
 useEffect(()=>{
  const el=host.current;if(!el)return;
  let renderer,frame,alive=true;
  try{
   const scene=new THREE.Scene();scene.background=new THREE.Color("#050a18");
   const camera=new THREE.PerspectiveCamera(48,el.clientWidth/Math.max(el.clientHeight,1),.1,500);
   let distance=mode==="meteors"?13:mode==="meteoroids"?19:mode==="comets"?31:24,theta=.28,phi=.85,drag=false,lx=0,ly=0;
   renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.8));renderer.setSize(el.clientWidth,el.clientHeight);el.appendChild(renderer.domElement);
   scene.add(new THREE.AmbientLight(0xffffff,1.15));const sunLight=new THREE.PointLight(0xffd6a0,170,180);scene.add(sunLight);
   const starGeo=new THREE.BufferGeometry(),starPos=[];for(let i=0;i<2200;i++){starPos.push((Math.random()-.5)*180,(Math.random()-.5)*130,(Math.random()-.5)*180);}starGeo.setAttribute("position",new THREE.Float32BufferAttribute(starPos,3));scene.add(new THREE.Points(starGeo,new THREE.PointsMaterial({color:"#b7c9ee",size:.11,transparent:true,opacity:.9})));
   const sun=new THREE.Mesh(new THREE.SphereGeometry(1.65,32,32),new THREE.MeshBasicMaterial({color:"#ffca70"}));scene.add(sun);
   const earth=new THREE.Mesh(new THREE.SphereGeometry(1.05,32,24),new THREE.MeshStandardMaterial({color:"#347fc1",roughness:.9,metalness:.02}));earth.position.set(0,0,0);scene.add(earth);
   const cloud=new THREE.Mesh(new THREE.SphereGeometry(1.065,32,24),new THREE.MeshBasicMaterial({color:"#b5e8f6",transparent:true,opacity:.13,wireframe:true}));cloud.position.copy(earth.position);scene.add(cloud);
   const addOrbit=(a,e,color="#34445f",tilt=.0)=>{const pts=[];for(let i=0;i<240;i++){const t=i/240*Math.PI*2,r=a*(1-e*e)/(1+e*Math.cos(t));pts.push(new THREE.Vector3(((mode==="asteroids"||mode==="comets")?-8:0)+Math.cos(t)*r*Math.cos(tilt),Math.sin(t)*r*.32,Math.sin(t)*r*Math.sin(tilt)));}const line=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color,transparent:true,opacity:.8}));scene.add(line);return line;};
   const rocks=[],moving=[],trails=[];
   if(mode==="asteroids"){
    sun.position.set(-8,0,0);earth.position.set(0,0,0);cloud.position.copy(earth.position);addOrbit(1,.02,"#416b91");
    const beltPos=[];for(let i=0;i<1800;i++){const a=Math.random()*Math.PI*2,r=5.5+Math.random()*2.2;beltPos.push(-8+Math.cos(a)*r,(Math.random()-.5)*.5,Math.sin(a)*r);}const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(beltPos,3));scene.add(new THREE.Points(g,new THREE.PointsMaterial({color:"#b99c80",size:.075,transparent:true,opacity:.82})));
    const a=Number(selected?.a)||2.4,e=Number(selected?.e)||.12;addOrbit(a,e,"#7cded4",.08);
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.28,1),new THREE.MeshStandardMaterial({color:selected?.color||"#b9a18a",roughness:1}));scene.add(rock);moving.push({mesh:rock,a,e,speed:.00028,phase:0});
    for(let i=0;i<9;i++){const r=.11+Math.random()*.13,m=new THREE.Mesh(new THREE.DodecahedronGeometry(r,0),new THREE.MeshStandardMaterial({color:"#9b8c7d",roughness:1}));const ang=Math.random()*Math.PI*2,rad=5.5+Math.random()*2.2;m.position.set(-8+Math.cos(ang)*rad,(Math.random()-.5)*.5,Math.sin(ang)*rad);scene.add(m);rocks.push(m);}
   }else if(mode==="comets"){
    sun.position.set(-8,0,0);earth.position.set(0,0,0);cloud.position.copy(earth.position);const a=Math.max(5,Math.min(23,Number(selected?.a)||13)),e=Math.max(.05,Math.min(.92,Number(selected?.e)||.65));addOrbit(a,e,"#77dfd5",.25);
    const nucleus=new THREE.Mesh(new THREE.IcosahedronGeometry(.3,1),new THREE.MeshStandardMaterial({color:"#b6c5c4",roughness:1}));scene.add(nucleus);moving.push({mesh:nucleus,a,e,speed:.00012,phase:Math.PI*.72});
    const tailGeo=new THREE.BufferGeometry(),tailPositions=new Float32Array(420*3);for(let i=0;i<420;i++){const t=Math.random()*5;tailPositions[i*3]=t;tailPositions[i*3+1]=(Math.random()-.5)*(.15+t*.11);tailPositions[i*3+2]=(Math.random()-.5)*(.15+t*.11);}tailGeo.setAttribute("position",new THREE.BufferAttribute(tailPositions,3));const tail=new THREE.Points(tailGeo,new THREE.PointsMaterial({color:"#85e5ed",size:.075,transparent:true,opacity:.72}));nucleus.add(tail);
   }else if(mode==="meteors"||mode==="meteoroids"){
    sun.visible=false;earth.position.set(0,0,0);cloud.position.copy(earth.position);
    const count=mode==="meteors"?95:65;for(let i=0;i<count;i++){const m=new THREE.Mesh(new THREE.SphereGeometry(mode==="meteors"?.025:.06,8,6),new THREE.MeshBasicMaterial({color:mode==="meteors"?(selected?.color||"#8ee8ff"):"#c6a98b"}));const ang=Math.random()*Math.PI*2,rad=mode==="meteors"?7+Math.random()*5:4+Math.random()*12;m.position.set(Math.cos(ang)*rad,(Math.random()-.5)*10,Math.sin(ang)*rad);scene.add(m);const tailGeo=new THREE.BufferGeometry().setFromPoints([m.position.clone(),m.position.clone().add(new THREE.Vector3(-.35,.18,-.2))]);const tail=new THREE.Line(tailGeo,new THREE.LineBasicMaterial({color:mode==="meteors"?(selected?.color||"#8ee8ff"):"#a6aab1",transparent:true,opacity:.45}));scene.add(tail);moving.push({mesh:m,tail,phase:Math.random()*Math.PI*2,speed:.008+Math.random()*.018,rad});}
    const radiant=new THREE.Mesh(new THREE.SphereGeometry(.16,12,8),new THREE.MeshBasicMaterial({color:selected?.color||"#8ee8ff"}));const d=selected?.direction||[.3,.7,-.5];radiant.position.set(d[0]*8,d[1]*8,d[2]*8);scene.add(radiant);
    if(mode==="meteors"){const ring=new THREE.Mesh(new THREE.TorusGeometry(1.12,.018,6,96),new THREE.MeshBasicMaterial({color:"#7fc4f0",transparent:true,opacity:.6}));ring.rotation.x=Math.PI/2;earth.add(ring);}
   }
   const down=e=>{drag=true;lx=e.clientX;ly=e.clientY;renderer.domElement.setPointerCapture?.(e.pointerId);},move=e=>{if(!drag)return;theta-=(e.clientX-lx)*.006;phi=Math.max(.12,Math.min(1.48,phi+(e.clientY-ly)*.005));lx=e.clientX;ly=e.clientY;},up=()=>drag=false,wheel=e=>{distance=Math.max(5,Math.min(70,distance+e.deltaY*.025));};
   renderer.domElement.addEventListener("pointerdown",down);renderer.domElement.addEventListener("pointermove",move);renderer.domElement.addEventListener("pointerup",up);renderer.domElement.addEventListener("pointercancel",up);renderer.domElement.addEventListener("wheel",wheel,{passive:true});
   const resize=()=>{if(!el.clientWidth||!el.clientHeight)return;camera.aspect=el.clientWidth/el.clientHeight;camera.updateProjectionMatrix();renderer.setSize(el.clientWidth,el.clientHeight);};window.addEventListener("resize",resize);
   control.current={zoomIn:()=>distance=Math.max(5,distance-3),zoomOut:()=>distance=Math.min(70,distance+3),reset:()=>{theta=.28;phi=.85;distance=mode==="meteors"?13:mode==="meteoroids"?19:mode==="comets"?31:24;}};
   const animate=()=>{if(!alive)return;frame=requestAnimationFrame(animate);const t=Date.now();earth.rotation.y+=.001;cloud.rotation.y+=.0008;rocks.forEach((m,i)=>{m.rotation.x+=.002;m.rotation.y+=.003;});
    if(playing){moving.forEach((o,i)=>{if(o.a){o.phase+=o.speed;const r=o.a*(1-o.e*o.e)/(1+o.e*Math.cos(o.phase));o.mesh.position.set(-8+Math.cos(o.phase)*r,Math.sin(o.phase)*r*.32,Math.sin(o.phase)*r*.25);}else{const p=o.phase+t*.0001*o.speed*40;o.mesh.position.x+=Math.cos(p)*o.speed*2;o.mesh.position.z+=Math.sin(p)*o.speed*2;if(o.mesh.position.length()>17)o.mesh.position.set((Math.random()-.5)*12,(Math.random()-.5)*8,(Math.random()-.5)*12);if(o.tail){const arr=o.tail.geometry.attributes.position;arr.setXYZ(0,o.mesh.position.x,o.mesh.position.y,o.mesh.position.z);arr.setXYZ(1,o.mesh.position.x-.42,o.mesh.position.y+.2,o.mesh.position.z-.25);arr.needsUpdate=true;}}});}
    camera.position.set(distance*Math.sin(theta)*Math.cos(phi),distance*Math.sin(phi),distance*Math.cos(theta)*Math.cos(phi));camera.lookAt(mode==="asteroids"||mode==="comets"?-3.2:0,0,0);renderer.render(scene,camera);
   };animate();
   return()=>{alive=false;cancelAnimationFrame(frame);window.removeEventListener("resize",resize);renderer.domElement.removeEventListener("pointerdown",down);renderer.domElement.removeEventListener("pointermove",move);renderer.domElement.removeEventListener("pointerup",up);renderer.domElement.removeEventListener("pointercancel",up);renderer.domElement.removeEventListener("wheel",wheel);renderer.dispose();if(renderer.domElement.parentNode===el)el.removeChild(renderer.domElement);scene.traverse(o=>{o.geometry?.dispose?.();if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material?.dispose?.();});};
  }catch(e){onError?.(e.message);}
 },[mode,selected?.id,selected?.a,selected?.e,selected?.color,selected?.direction,playing]);
 return <div className="sb3d-canvas" ref={host}><div className="sb3d-canvas-label">REAL-TIME INTERACTION · DRAG TO ROTATE · PINCH / SCROLL TO ZOOM</div><div className="sb3d-controls"><button onClick={()=>control.current?.zoomIn()}>＋</button><button onClick={()=>control.current?.zoomOut()}>−</button><button onClick={()=>control.current?.reset()}>Reset view</button></div></div>;
}

export default function SmallBodies3D(){
 const[mode,setMode]=useState("asteroids"),[selectedId,setSelectedId]=useState("vesta"),[comets,setComets]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState(""),[playing,setPlaying]=useState(true),[sceneError,setSceneError]=useState("");
 useEffect(()=>{let live=true;setLoading(true);fetch("/api/space/comets").then(r=>r.json().then(d=>({ok:r.ok,d}))).then(({ok,d})=>{if(!live)return;if(!ok)throw new Error(d.error||"Comet catalogue unavailable");setComets(d.items||[]);}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[]);
 const list=mode==="asteroids"?ASTEROIDS:mode==="comets"?comets.map(x=>({id:String(x.spkid||x.pdes||x.full_name),name:x.full_name||x.pdes||"Unnamed comet",kind:"JPL comet catalogue",diameter:x.diameter?x.diameter+" km":"Not reported",a:Number(x.a),e:Number(x.e),q:Number(x.q),period:x.per,color:"#82e1d7",description:"JPL SBDB catalogue orbit. This is an orbital reference, not a live position."})):mode==="meteors"?SHOWERS:ASTEROIDS;
 const selected=useMemo(()=>list.find(x=>x.id===selectedId)||list[0]||null,[list,selectedId]);
 useEffect(()=>{if(list.length&&!list.some(x=>x.id===selectedId))setSelectedId(list[0].id);},[mode,list.length,selectedId]);
 const chooseMode=m=>{setMode(m);setSceneError("");setError("");};
 return <section className="small-bodies-3d">
  <header className="sb3d-head"><div><small>ORBIT SCOPE · INTERACTIVE 3D</small><h2>Small Bodies & Meteor Showers | விண்வெளிச் சிறுபொருட்கள்</h2><p>Explore asteroids, comet orbits, meteoroid streams and meteor-shower radiants in an interactive 3D scene.</p></div><span className="sb3d-live">3D EXPLORER</span></header>
  <nav className="sb3d-tabs">{[["asteroids","Asteroids · சிறுகோள்கள்"],["comets","Comets · வால் நட்சத்திரங்கள்"],["meteors","Meteor showers · விண்கல் மழை"],["meteoroids","Meteoroids · விண்கல் துகள்கள்"]].map(([id,label])=><button key={id} className={mode===id?"active":""} onClick={()=>chooseMode(id)}>{label}</button>)}</nav>
  <div className="sb3d-layout"><div className="sb3d-visual"><Scene3D mode={mode} selected={selected} playing={playing} onError={setSceneError}/><div className="sb3d-motion"><button onClick={()=>setPlaying(v=>!v)}>{playing?"Pause animation":"Play animation"}</button><span>Model scale is illustrative; motion is a teaching simulation.</span></div>{sceneError&&<p className="sb3d-error">3D renderer: {sceneError}. Try a browser with WebGL support.</p>}</div>
   <aside className="sb3d-panel"><label>{mode==="asteroids"?"SELECT AN ASTEROID":mode==="comets"?"JPL COMET CATALOGUE":mode==="meteors"?"SELECT A METEOR SHOWER":"METEOROID STREAM"}</label>
    {mode==="meteoroids"?<><h3>Small rocky / metallic bodies</h3><p className="sb3d-description">Meteoroids are natural solid objects travelling through space. When one enters Earth's atmosphere and produces a visible streak, the phenomenon is called a meteor. If material reaches the ground, it is a meteorite.</p><div className="sb3d-fact"><b>3D scene</b><span>Animated particles show an illustrative stream approaching Earth; they are not tracked individual particles.</span></div></>:<>{mode==="comets"&&<p className="sb3d-help">{loading?"Loading JPL comet catalogue…":comets.length+" comet records available"}</p>}<div className="sb3d-select-wrap"><select value={selected?.id||""} onChange={e=>setSelectedId(e.target.value)}>{list.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></div>{selected&&<><h3>{selected.name}</h3><span className="sb3d-kind">{selected.kind}</span><p className="sb3d-description">{selected.description}</p><div className="sb3d-facts">{mode==="meteors"?<><div><small>Typical peak</small><b>{selected.peak}</b></div><div><small>Radiant constellation</small><b>{selected.radiant}</b></div><div><small>Parent body</small><b>{selected.parent}</b></div><div><small>Activity</small><b>{selected.rate}</b></div></>:<><div><small>Approx. diameter</small><b>{selected.diameter}</b></div><div><small>Semi-major axis</small><b>{Number.isFinite(selected.a)?fmt(selected.a)+" AU":"Not available"}</b></div><div><small>Eccentricity</small><b>{Number.isFinite(selected.e)?fmt(selected.e,3):"Not available"}</b></div><div><small>Perihelion</small><b>{Number.isFinite(selected.q)?fmt(selected.q)+" AU":"Not available"}</b></div></>}</div></>}</>}
    {mode==="comets"&&error&&<p className="sb3d-error">{error}</p>}
    <div className="sb3d-caveat">{mode==="meteors"?"Meteor-shower activity and radiant are recurring reference information. The animated meteors are not a forecast of tonight's observed rate.":mode==="comets"?"Catalogue elements are supplied by JPL SBDB. The 3D path is a simplified visualisation and not a propagated ephemeris.":"Object sizes and orbital paths are schematic and not to scale. Current object positions are not represented."}</div>
   </aside>
  </div>
  <div className="sb3d-footer"><span>Scientific reference: <a href="https://ssd.jpl.nasa.gov/doc/sbdb_query.html" target="_blank" rel="noreferrer">JPL Small-Body Database</a></span><span>Visual model: Three.js · English + Tamil labels planned for detail expansion</span></div>
 </section>;
}
