import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
// OrbitControls removed: use fixed follow camera
import { io } from 'socket.io-client';

function App(){
  const mountRef = useRef();
  const socketRef = useRef();
  const playersRef = useRef({});
  const itemsRef = useRef({});
  const [players, setPlayers] = useState({});
  const [items, setItems] = useState({});
  const [meId, setMeId] = useState(null);
  const meIdRef = useRef(null);
  const [hp, setHp] = useState(0);
  const [money, setMoney] = useState(0);
  const [shopOpen, setShopOpen] = useState(false);
  const [boostOpen, setBoostOpen] = useState(false);
  const [error, setError] = useState(null);
  const [nick, setNick] = useState('');
  const [started, setStarted] = useState(false);

  useEffect(()=>{
    if (!started) return;
    try{
      const socket = io();
      socketRef.current = socket;

    const regNick = nick || ('Player'+Math.floor(Math.random()*1000));
    socket.emit('register', { nick: regNick });

    socket.on('init', (data)=>{
      setMeId(data.id);
      meIdRef.current = data.id;
      setPlayers(data.players || {});
      playersRef.current = data.players || {};
      setItems(data.items || {});
      itemsRef.current = data.items || {};
      if (data.players && data.players[data.id]){
        setHp(data.players[data.id].hp);
        setMoney(data.players[data.id].money);
      }
    });
    socket.on('state', (s)=>{
      setPlayers(s.players || {});
      playersRef.current = s.players || {};
      setItems(s.items || {});
      itemsRef.current = s.items || {};
      if (meIdRef.current && s.players[meIdRef.current]){ setHp(s.players[meIdRef.current].hp); setMoney(s.players[meIdRef.current].money); }
    });
    socket.on('itemSpawn', (it)=>{ setItems(prev=>{ const n = { ...prev, [it.id]: it }; itemsRef.current = n; return n; }); });
    socket.on('itemPicked', ({ id })=>{ setItems(prev=>{ const n = { ...prev }; delete n[id]; itemsRef.current = n; return n; }); });
    socket.on('bought', (r)=>{ if (r.ok) setMoney(r.money); });

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, window.innerWidth/window.innerHeight, 0.1, 1000);
    camera.position.set(0, 15, 25);
    const renderer = new THREE.WebGLRenderer({ antialias:true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    mountRef.current.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 0.6); scene.add(ambient);
    const dir = new THREE.DirectionalLight(0xffffff, 0.6); dir.position.set(5,10,7); scene.add(dir);

    const gmat = new THREE.MeshStandardMaterial({ color:'#2b2b2b' });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200,200), gmat); ground.rotation.x = -Math.PI/2; scene.add(ground);

    const localGroup = new THREE.Group(); scene.add(localGroup);

    const otherGroups = {};

    function makePlayerMesh(){
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2,3,1.2), new THREE.MeshStandardMaterial({ color: '#4477ff' })); body.position.y = 1.5; g.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.2,1.2,1.2), new THREE.MeshStandardMaterial({ color: '#ffcc99' })); head.position.y = 3.4; g.add(head);
      // legs
      const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.6,1.4,0.6), new THREE.MeshStandardMaterial({ color:'#333' })); leftLeg.position.set(-0.5,0.7,0); g.add(leftLeg);
      const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.6,1.4,0.6), new THREE.MeshStandardMaterial({ color:'#333' })); rightLeg.position.set(0.5,0.7,0); g.add(rightLeg);
      const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.6,2,0.6), new THREE.MeshStandardMaterial({ color: '#777' })); leftArm.position.set(-1.6,2,0); g.add(leftArm);
      const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.6,2,0.6), new THREE.MeshStandardMaterial({ color: '#777' })); rightArm.position.set(1.6,2,0); rightArm.name = 'rightArm'; g.add(rightArm);
      // weapon as small box at end of right arm (pistol)
      const gun = new THREE.Mesh(new THREE.BoxGeometry(0.9,0.4,0.3), new THREE.MeshStandardMaterial({ color:'#111' })); gun.position.set(0.9, -0.6, 0); rightArm.add(gun);
      return g;
    }

    const itemMeshes = {};

    function updateScene(){
      const currentPlayers = playersRef.current || {};
      const currentItems = itemsRef.current || {};
      Object.keys(currentPlayers).forEach(id=>{
        const p = currentPlayers[id];
        let g = (id===meIdRef.current) ? localGroup : otherGroups[id];
        if (!g){
          g = makePlayerMesh();
          if (id===meIdRef.current) localGroup.add(g); else { scene.add(g); otherGroups[id] = g; }
        }
        g.position.set(p.x||0, p.y||0, p.z||0);
        g.rotation.y = p.rotY || 0;
        const aim = p.aim || null;
        const rightArm = g.getObjectByName('rightArm');
        if (rightArm && aim){
          const dx = aim.x - g.position.x; const dz = aim.z - g.position.z; const dy = (aim.y||0) - g.position.y;
          const yaw = Math.atan2(dx, dz);
          const localYaw = yaw - g.rotation.y;
          const clampYaw = Math.max(-Math.PI/2, Math.min(Math.PI/2, localYaw));
          const dist = Math.sqrt(dx*dx + dz*dz);
          const pitch = Math.atan2(dy, dist);
          const clampPitch = Math.max(-Math.PI/4, Math.min(Math.PI/4, pitch));
          rightArm.rotation.set(-clampPitch, clampYaw, 0);
        }
      });

      Object.keys(currentItems).forEach(id=>{
        const it = currentItems[id];
        if (!itemMeshes[id]){
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.8,0.8,0.8), new THREE.MeshStandardMaterial({ color:'#ffcc00' }));
          scene.add(m); itemMeshes[id] = m;
        }
        itemMeshes[id].position.set(it.x, 0.4, it.z);
      });
      Object.keys(itemMeshes).forEach(id=>{ if (!currentItems[id]){ scene.remove(itemMeshes[id]); delete itemMeshes[id]; } });
    }

    // no orbit controls: camera follows player

    function animate(){
      requestAnimationFrame(animate);
      updateScene();
      // follow local player
      const p = playersRef.current && playersRef.current[meIdRef.current];
      if (p){
        // position camera behind and above player
        camera.position.lerp(new THREE.Vector3(p.x, (p.y||0)+12, (p.z||0)+20), 0.12);
        camera.lookAt(new THREE.Vector3(p.x, (p.y||0)+2, p.z));
      }
      renderer.render(scene, camera);
    }
    animate();

    const keys = {};
    window.addEventListener('keydown', e=>{ keys[e.key.toLowerCase()] = true; });
    window.addEventListener('keyup', e=>{ keys[e.key.toLowerCase()] = false; });

    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let lastAim = { x:0,y:0,z:0 };
    function onMouseMove(e){
      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = - (e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const plane = new THREE.Plane(new THREE.Vector3(0,1,0), 0);
      const pt = new THREE.Vector3();
      raycaster.ray.intersectPlane(plane, pt);
      if (pt){ lastAim = { x: pt.x, y: pt.y, z: pt.z }; }
    }
    window.addEventListener('mousemove', onMouseMove);

    let last = performance.now();
    function tick(){
      const now = performance.now();
      const dt = (now-last)/1000; last = now;
      if (meIdRef.current && players[meIdRef.current]){
        const p = players[meIdRef.current];
        let speed = 6 + (p.upgrades && p.upgrades.speed? p.upgrades.speed:0);
        let moved = false;
        if (keys['w']){ p.z -= speed*dt; moved = true; }
        if (keys['s']){ p.z += speed*dt; moved = true; }
        if (keys['a']){ p.x -= speed*dt; moved = true; }
        if (keys['d']){ p.x += speed*dt; moved = true; }
        const dx = lastAim.x - p.x; const dz = lastAim.z - p.z;
        const rotY = Math.atan2(dx, dz);
        p.rotY = rotY;
        p.aim = lastAim;
        if (moved || true){ socket.emit('update', { x:p.x, z:p.z, y: p.y||0, rotY: p.rotY, aim: p.aim }); }
      }
      requestAnimationFrame(tick);
    }
    tick();

    window.addEventListener('keydown', e=>{ if (e.key.toLowerCase()==='e'){ if (!meIdRef.current) return; const p = players[meIdRef.current]; if (!p) return; Object.values(items).forEach(it=>{ const dx = p.x-it.x; const dz = p.z-it.z; if (Math.sqrt(dx*dx+dz*dz) < 3){ socket.emit('pickup', it.id); } }); } });

    window.addEventListener('click', (e)=>{
      const el = e.target;
      if (el && el.dataset && el.dataset.buy){ socket.emit('buy', el.dataset.buy); }
    });

    return ()=>{
      try{
        socket.disconnect();
      }catch(e){}
      try{ renderer.dispose(); }catch(e){}
      try{ if (mountRef.current && renderer && renderer.domElement && mountRef.current.contains(renderer.domElement)) mountRef.current.removeChild(renderer.domElement); }catch(e){}
    };
    }catch(err){
      console.error('Init error:', err);
      setError(err.message || String(err));
    }
  }, [started]);

  return (
    <div>
        {error && <div style={{position:'fixed',left:10,top:10,zIndex:9999,background:'rgba(200,30,30,0.9)',color:'#fff',padding:10,borderRadius:6}}>Error: {error}</div>}

        {!started && (
          <div style={{position:'fixed',left:0,top:0,right:0,bottom:0,display:'flex',alignItems:'center',justifyContent:'center',zIndex:999}}>
            <div style={{background:'#fff',padding:20,borderRadius:8,boxShadow:'0 4px 12px rgba(0,0,0,0.4)'}}>
              <h3 style={{marginTop:0}}>Enter nickname</h3>
              <input autoFocus value={nick} onChange={e=>setNick(e.target.value)} onKeyDown={e=>{ if (e.key==='Enter'){ setStarted(true); } }} style={{width:300,padding:8}} />
              <div style={{marginTop:12,display:'flex',justifyContent:'flex-end'}}>
                <button onClick={()=>setStarted(true)} style={{padding:'6px 12px'}}>OK</button>
              </div>
            </div>
          </div>
        )}

        <div ref={mountRef} style={{ width: '100vw', height: '100vh' }}></div>
      <div id="hud" style={{ position:'absolute', left:10, top:10, color:'#fff', zIndex:50 }}>
        <div id="top-left" style={{ background:'rgba(0,0,0,0.6)', padding:8, borderRadius:6 }}>Health: <span id="hp">{hp}</span> Money: ${money}</div>
      </div>

      <div id="bottom-right" style={{ position:'absolute', right:10, bottom:10, zIndex:50 }}>
        <div id="boostIcon" title="Boosts" style={{ width:48, height:48, background:'rgba(0,0,0,0.6)', color:'#fff', display:'flex', alignItems:'center', justifyContent:'center', borderRadius:6, cursor:'pointer' }} onClick={()=>setBoostOpen(true)}>⚡</div>
      </div>

      {shopOpen && <div className="overlay"><div className="panel"><h3>Shop</h3><div className="shop-item">HP Max (+50) — $50 <button data-buy="hpmax">Buy</button></div><div className="shop-item">Speed +1 — $40 <button data-buy="speed">Buy</button></div><button onClick={()=>setShopOpen(false)} id="closeShop">Close</button></div></div>}

      {boostOpen && <div className="overlay"><div className="panel"><h3>Boost</h3><p>Pick boosts on the map to get money. Press <b>E</b> to pick nearby boosts.</p><button onClick={()=>setBoostOpen(false)} id="closeBoost">Close</button></div></div>}

      <div style={{ position:'absolute', left:10, bottom:10, zIndex:50 }}>
        <button onClick={()=>setShopOpen(true)}>Open Shop</button>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(React.createElement(App));
