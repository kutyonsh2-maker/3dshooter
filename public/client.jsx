const { useEffect, useRef, useState } = React;

function App(){
  const mountRef = useRef();
  const socketRef = useRef();
  const [players, setPlayers] = useState({});
  const [items, setItems] = useState({});
  const [meId, setMeId] = useState(null);
  const [hp, setHp] = useState(0);
  const [money, setMoney] = useState(0);
  const [shopOpen, setShopOpen] = useState(false);
  const [boostOpen, setBoostOpen] = useState(false);

  useEffect(()=>{
    const THREE = window.THREE;
    const socket = io();
    socketRef.current = socket;

    // ask nick
    const nick = prompt('Enter nickname') || ('Player'+Math.floor(Math.random()*1000));
    socket.emit('register', { nick });

    socket.on('init', (data)=>{
      setMeId(data.id);
      setPlayers(data.players || {});
      setItems(data.items || {});
      if (data.players && data.players[data.id]){
        setHp(data.players[data.id].hp);
        setMoney(data.players[data.id].money);
      }
    });
    socket.on('state', (s)=>{ setPlayers(s.players || {}); setItems(s.items || {}); if (meId && s.players[meId]){ setHp(s.players[meId].hp); setMoney(s.players[meId].money); } });
    socket.on('itemSpawn', (it)=>{ setItems(prev=>({ ...prev, [it.id]: it })); });
    socket.on('itemPicked', ({ id })=>{ setItems(prev=>{ const n = { ...prev }; delete n[id]; return n; }); });
    socket.on('bought', (r)=>{ if (r.ok) setMoney(r.money); });

    // Three.js setup
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, window.innerWidth/window.innerHeight, 0.1, 1000);
    camera.position.set(0, 15, 25);
    const renderer = new THREE.WebGLRenderer({ antialias:true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    mountRef.current.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 0.6); scene.add(ambient);
    const dir = new THREE.DirectionalLight(0xffffff, 0.6); dir.position.set(5,10,7); scene.add(dir);

    // ground
    const gmat = new THREE.MeshStandardMaterial({ color:'#2b2b2b' });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(200,200), gmat); ground.rotation.x = -Math.PI/2; scene.add(ground);

    const localGroup = new THREE.Group(); scene.add(localGroup);

    const otherGroups = {};

    function makePlayerMesh(){
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2,3,1.2), new THREE.MeshStandardMaterial({ color: '#4477ff' })); body.position.y = 1.5; g.add(body);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.2,1.2,1.2), new THREE.MeshStandardMaterial({ color: '#ffcc99' })); head.position.y = 3.4; g.add(head);
      const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.6,2,0.6), new THREE.MeshStandardMaterial({ color: '#777' })); leftArm.position.set(-1.6,2,0); g.add(leftArm);
      const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.6,2,0.6), new THREE.MeshStandardMaterial({ color: '#777' })); rightArm.position.set(1.6,2,0); rightArm.name = 'rightArm'; g.add(rightArm);
      // weapon as small box at end of right arm
      const gun = new THREE.Mesh(new THREE.BoxGeometry(0.8,0.4,0.4), new THREE.MeshStandardMaterial({ color:'#222' })); gun.position.set(0.9, -0.6, 0); rightArm.add(gun);
      return g;
    }

    // map items markers
    const itemMeshes = {};

    function updateScene(){
      // sync players
      Object.keys(players).forEach(id=>{
        const p = players[id];
        let g = (id===meId) ? localGroup : otherGroups[id];
        if (!g){
          g = makePlayerMesh();
          if (id===meId) localGroup.add(g); else { scene.add(g); otherGroups[id] = g; }
        }
        g.position.set(p.x||0, p.y||0, p.z||0);
        g.rotation.y = p.rotY || 0;
        // aim handling: for local player compute aim from mouse stored in p.aim or from local state
        const aim = p.aim || null;
        const rightArm = g.getObjectByName('rightArm');
        if (rightArm && aim){
          // aim: { x,z,y }
          const dx = aim.x - g.position.x; const dz = aim.z - g.position.z; const dy = (aim.y||0) - g.position.y;
          const yaw = Math.atan2(dx, dz); // world yaw of aim
          // convert to local yaw (relative to player forward)
          const localYaw = yaw - g.rotation.y;
          // clamp yaw to +/- 90 deg (half body)
          const clampYaw = Math.max(-Math.PI/2, Math.min(Math.PI/2, localYaw));
          // pitch from horizontal
          const dist = Math.sqrt(dx*dx + dz*dz);
          const pitch = Math.atan2(dy, dist);
          const clampPitch = Math.max(-Math.PI/4, Math.min(Math.PI/4, pitch));
          rightArm.rotation.set(-clampPitch, clampYaw, 0);
        }
      });

      // items
      Object.keys(items).forEach(id=>{
        const it = items[id];
        if (!itemMeshes[id]){
          const m = new THREE.Mesh(new THREE.BoxGeometry(0.8,0.8,0.8), new THREE.MeshStandardMaterial({ color:'#ffcc00' }));
          scene.add(m); itemMeshes[id] = m;
        }
        itemMeshes[id].position.set(it.x, 0.4, it.z);
      });
      // remove gone
      Object.keys(itemMeshes).forEach(id=>{ if (!items[id]){ scene.remove(itemMeshes[id]); delete itemMeshes[id]; } });
    }

    // simple orbit control for camera
    const controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.target.set(0,2,0);

    function animate(){
      requestAnimationFrame(animate);
      updateScene();
      renderer.render(scene, camera);
    }
    animate();

    // local input: move with WASD
    const keys = {};
    window.addEventListener('keydown', e=>{ keys[e.key.toLowerCase()] = true; });
    window.addEventListener('keyup', e=>{ keys[e.key.toLowerCase()] = false; });

    // mouse aim: raycast to ground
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

    // game loop for movement
    let last = performance.now();
    function tick(){
      const now = performance.now();
      const dt = (now-last)/1000; last = now;
      if (meId && players[meId]){
        const p = players[meId];
        let speed = 6 + (p.upgrades && p.upgrades.speed? p.upgrades.speed:0);
        let moved = false;
        if (keys['w']){ p.z -= speed*dt; moved = true; }
        if (keys['s']){ p.z += speed*dt; moved = true; }
        if (keys['a']){ p.x -= speed*dt; moved = true; }
        if (keys['d']){ p.x += speed*dt; moved = true; }
        // rotate toward mouse
        const dx = lastAim.x - p.x; const dz = lastAim.z - p.z;
        const rotY = Math.atan2(dx, dz);
        p.rotY = rotY;
        p.aim = lastAim;
        if (moved || true){ socket.emit('update', { x:p.x, z:p.z, y: p.y||0, rotY: p.rotY, aim: p.aim }); }
      }
      requestAnimationFrame(tick);
    }
    tick();

    // pickup on E
    window.addEventListener('keydown', e=>{ if (e.key.toLowerCase()==='e'){ // try pickup nearest
      if (!meId) return; const p = players[meId]; if (!p) return; Object.values(items).forEach(it=>{ const dx = p.x-it.x; const dz = p.z-it.z; if (Math.sqrt(dx*dx+dz*dz) < 3){ socket.emit('pickup', it.id); } }); } });

    // shop buttons
    window.addEventListener('click', (e)=>{
      const el = e.target;
      if (el && el.dataset && el.dataset.buy){ socket.emit('buy', el.dataset.buy); }
    });

    // cleanup
    return ()=>{
      socket.disconnect();
      renderer.dispose();
      mountRef.current.removeChild(renderer.domElement);
    };
  }, [meId]);

  return (
    <div>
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

ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));
