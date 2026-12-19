import React,{useCallback,useEffect,useMemo,useRef,useState}from"react";
import*as THREE from"three";
import"./live-solar-system.css";

const OBJECTS=[
  ["mercury","Mercury","#aaa39a"],["venus","Venus","#e8c58b"],["earth","Earth","#4c9ee8"],
  ["mars","Mars","#d96f4f"],["jupiter","Jupiter","#d6aa83"],["saturn","Saturn","#e7d3a2"],
  ["uranus","Uranus","#83d6d9"],["neptune","Neptune","#4777d5"],["pluto","Pluto","#b9a6a0"]
];
const numberPattern="([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[Ee][+-]?\\d+)?)";
function parseFirstVector(result){
  const section=String(result||"").split("$$SOE")[1]?.split("$$EOE")[0];
  if(!section)throw new Error("JPL response did not contain an ephemeris data block.");
  const date=section.match(/(\\d{7}\\.\\d+)\\s*=\\s*A\\.D\\.\\s*([^\\n]+)/);
  const xyz=new RegExp("X\\s*=\\s*"+numberPattern+"\\s+Y\\s*=\\s*"+numberPattern+"\\s+Z\\s*=\\s*"+numberPattern).exec(section);
  const velocity=new RegExp("VX\\s*=\\s*"+numberPattern+"\\s+VY\\s*=\\s*"+numberPattern+"\\s+VZ\\s*=\\s*"+numberPattern).exec(section);
  if(!xyz)throw new Error("JPL vector coordinates could not be parsed.");
  return {jd:date?.[1]||null,date:date?.[2]?.trim()||"JPL epoch",x:Number(xyz[1]),y:Number(xyz[2]),z:Number(xyz[3]),vx:velocity?Number(velocity[1]):null,vy:velocity?Number(velocity[2]):null,vz:velocity?Number(velocity[3]):null};
}
function LiveScene({items,selected,onSelect}){
  const host=useRef(null);
  useEffect(()=>{
    const el=host.current;if(!el||!items.length)return;
    let renderer,frame,alive=true;
    try{
      const scene=new THREE.Scene();scene.background=new THREE.Color("#070b18");
      const camera=new THREE.PerspectiveCamera(48,Math.max(1,el.clientWidth)/Math.max(1,el.clientHeight),.1,500);
      let distance=78,theta=.35,phi=.8,drag=false,lastX=0,lastY=0;
      renderer=new THREE.WebGLRenderer({antialias:false,alpha:false,powerPreference:"low-power"});
      renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.setSize(el.clientWidth,el.clientHeight);el.appendChild(renderer.domElement);
      scene.add(new THREE.AmbientLight(0xffffff,1.1));
      const sunLight=new THREE.PointLight(0xffd89b,950,260);scene.add(sunLight);
      const sun=new THREE.Mesh(new THREE.SphereGeometry(2.3,24,16),new THREE.MeshBasicMaterial({color:"#ffcc70"}));scene.add(sun);
      const starGeometry=new THREE.BufferGeometry(),starPositions=[];
      for(let i=0;i<550;i++)starPositions.push((Math.random()-.5)*180,(Math.random()-.5)*140,(Math.random()-.5)*180);
      starGeometry.setAttribute("position",new THREE.Float32BufferAttribute(starPositions,3));
      const stars=new THREE.Points(starGeometry,new THREE.PointsMaterial({color:"#9eafd0",size:.16}));scene.add(stars);
      const meshes=[];
      items.forEach(item=>{
        const radius=item.name==="Jupiter"?1.05:item.name==="Saturn"?.92:item.name==="Earth"?.48:.34;
        const mesh=new THREE.Mesh(new THREE.SphereGeometry(radius,18,14),new THREE.MeshStandardMaterial({color:item.color,roughness:.88}));
        // JPL vectors are heliocentric Ecliptic J2000 in AU. Axis mapping preserves the ecliptic plane.
        mesh.position.set(item.x*2,item.z*2,item.y*2);mesh.userData.name=item.name;scene.add(mesh);meshes.push(mesh);
        if(item.name==="Saturn"){const ring=new THREE.Mesh(new THREE.RingGeometry(1.15,1.62,40),new THREE.MeshBasicMaterial({color:"#cdbb99",side:THREE.DoubleSide,transparent:true,opacity:.68}));ring.rotation.x=-Math.PI/2.5;mesh.add(ring);}
      });
      let selectedLine=null;
      const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
      const down=e=>{drag=true;lastX=e.clientX;lastY=e.clientY;};
      const move=e=>{if(!drag)return;theta-=(e.clientX-lastX)*.006;phi=Math.max(.12,Math.min(1.48,phi+(e.clientY-lastY)*.004));lastX=e.clientX;lastY=e.clientY;};
      const up=()=>{drag=false;};
      const wheel=e=>{distance=Math.max(28,Math.min(150,distance+e.deltaY*.045));};
      const click=e=>{const rect=renderer.domElement.getBoundingClientRect();pointer.set((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1);raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObjects(meshes)[0];if(hit)onSelect(hit.object.userData.name);};
      renderer.domElement.addEventListener("pointerdown",down);window.addEventListener("pointermove",move);window.addEventListener("pointerup",up);renderer.domElement.addEventListener("wheel",wheel,{passive:true});renderer.domElement.addEventListener("click",click);
      const resize=()=>{if(!alive)return;camera.aspect=Math.max(1,el.clientWidth)/Math.max(1,el.clientHeight);camera.updateProjectionMatrix();renderer.setSize(el.clientWidth,el.clientHeight);};
      window.addEventListener("resize",resize);
      const animate=()=>{if(!alive)return;frame=requestAnimationFrame(animate);camera.position.set(distance*Math.sin(theta)*Math.cos(phi),distance*Math.sin(phi),distance*Math.cos(theta)*Math.cos(phi));camera.lookAt(0,0,0);renderer.render(scene,camera);};
      animate();
      return()=>{alive=false;cancelAnimationFrame(frame);window.removeEventListener("resize",resize);window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",up);renderer.domElement.removeEventListener("pointerdown",down);renderer.domElement.removeEventListener("wheel",wheel);renderer.domElement.removeEventListener("click",click);renderer.dispose();scene.traverse(o=>{o.geometry?.dispose?.();if(Array.isArray(o.material))o.material.forEach(m=>m.dispose());else o.material?.dispose?.();});if(renderer.domElement.parentNode===el)el.removeChild(renderer.domElement);};
    }catch(error){console.error("Live 3D renderer unavailable",error);el.dataset.webgl="unavailable";}
  },[items,onSelect]);
  return <div className="live3d-canvas" ref={host}><div className="live3d-hint">Drag to rotate · Scroll to zoom · Tap a planet to select</div></div>;
}
export default function LiveSolarSystem(){
  const[data,setData]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[selected,setSelected]=useState("Earth"),[fetchedAt,setFetchedAt]=useState(null),[epoch,setEpoch]=useState(null);
  const load=useCallback(async()=>{
    setBusy(true);setError("");
    try{
      const results=await Promise.all(OBJECTS.map(async([id,name,color])=>{
        const response=await fetch("/api/jpl/ephemeris?body="+id,{headers:{Accept:"application/json"}});
        const payload=await response.json();if(!response.ok)throw new Error(name+": "+(payload.error||"JPL request failed"));
        const vector=parseFirstVector(payload.result);
        return {id,name,color,...vector,source:payload.source,referenceFrame:payload.referenceFrame,units:payload.units,fetchedAt:payload.fetchedAt};
      }));
      const commonEpoch=results.every(x=>x.jd===results[0].jd);
      if(!commonEpoch)throw new Error("JPL returned different epochs for the selected objects. Refresh to avoid mixing positions.");
      setData(results);setEpoch(results[0].date);setFetchedAt(new Date().toISOString());
    }catch(e){setError(e.message||"Unable to retrieve live planetary positions.");setData([]);}
    finally{setBusy(false);}
  },[]);
  useEffect(()=>{load();},[load]);
  const active=useMemo(()=>data.find(x=>x.name===selected)||data[0]||null,[data,selected]);
  return <section className="live3d-page">
    <header className="live3d-header"><div><small>NASA/JPL HORIZONS · LIVE COMPUTED EPHEMERIS</small><h2>Data-backed 3D Solar System</h2><p>Current heliocentric positions calculated by JPL Horizons, displayed in the Ecliptic J2000 reference frame.</p></div><button onClick={load} disabled={busy}>{busy?"Updating positions…":"Refresh positions"}</button></header>
    {error&&<div className="live3d-error" role="alert">{error}</div>}
    {busy&&!data.length&&<div className="live3d-loading">Requesting synchronized planetary vectors from JPL Horizons…</div>}
    {data.length>0&&<>
      <div className="live3d-meta"><span><b>Epoch</b>{epoch}</span><span><b>Objects</b>{data.length} bodies</span><span><b>Retrieved</b>{new Date(fetchedAt).toLocaleString()}</span><span><b>Frame</b>Ecliptic J2000</span></div>
      <div className="live3d-layout"><div className="live3d-visual"><LiveScene items={data} selected={selected} onSelect={setSelected}/><div className="live3d-visual-foot">Positions are heliocentric and linearly scaled at 2 scene units per AU. Planet sizes are enlarged for visibility; sizes are not to scale.</div></div>
      <aside className="live3d-detail"><small>SELECTED BODY</small><h3>{active?.name||"Select a body"}</h3>{active&&<><div className="live3d-coords"><span>X <b>{active.x.toFixed(6)} AU</b></span><span>Y <b>{active.y.toFixed(6)} AU</b></span><span>Z <b>{active.z.toFixed(6)} AU</b></span><span>VX <b>{active.vx?.toFixed(8)} AU/day</b></span><span>VY <b>{active.vy?.toFixed(8)} AU/day</b></span><span>VZ <b>{active.vz?.toFixed(8)} AU/day</b></span></div><p>Heliocentric position and velocity at the displayed JPL epoch. These are computed state vectors, not impact-risk or observation-visibility predictions.</p></>}</aside></div>
      <div className="live3d-table-wrap"><table className="live3d-table"><thead><tr><th>Body</th><th>X (AU)</th><th>Y (AU)</th><th>Z (AU)</th><th>Speed (AU/day)</th></tr></thead><tbody>{data.map(item=><tr key={item.id} className={selected===item.name?"selected":""} onClick={()=>setSelected(item.name)}><td><i style={{background:item.color}}/>{item.name}</td><td>{item.x.toFixed(6)}</td><td>{item.y.toFixed(6)}</td><td>{item.z.toFixed(6)}</td><td>{Math.hypot(item.vx||0,item.vy||0,item.vz||0).toFixed(8)}</td></tr>)}</tbody></table></div>
      <p className="live3d-note">Scientific context: vectors are heliocentric, geometric Cartesian states in the Ecliptic J2000 frame; position units are AU and velocity units are AU/day. Planet meshes are enlarged and the view is an educational visualization, not a physical-scale rendering. This screen does not calculate apparent sky position from a ground observer.</p>
    </>}
    <footer className="live3d-source"><a href="https://ssd.jpl.nasa.gov/doc/horizons.html" target="_blank" rel="noreferrer">JPL Horizons API documentation</a><span>NASA/JPL source · cached server-side response</span></footer>
  </section>;
}
