(function(){
  // Plain JS game using global THREE and socket.io
  const root = document.getElementById('root');
  // HUD
  const hud = document.createElement('div'); hud.id = 'hud'; hud.style.position='absolute'; hud.style.left='10px'; hud.style.top='10px'; hud.style.color='#fff'; hud.style.zIndex=50;
  const topLeft = document.createElement('div'); topLeft.id='top-left'; topLeft.style.background='rgba(0,0,0,0.6)'; topLeft.style.padding='8px'; topLeft.style.borderRadius='6px'; topLeft.innerText = 'Health: 0 Money: $0';
  hud.appendChild(topLeft);
  document.body.appendChild(hud);

  // nickname modal
  const modal = document.createElement('div');
  modal.style.position='fixed'; modal.style.left=0; modal.style.top=0; modal.style.right=0; modal.style.bottom=0; modal.style.display='flex'; modal.style.alignItems='center'; modal.style.justifyContent='center'; modal.style.zIndex=999;
  const card = document.createElement('div'); card.style.background='#fff'; card.style.padding='20px'; card.style.borderRadius='8px'; card.style.boxShadow='0 4px 12px rgba(0,0,0,0.4)';
  const h = document.createElement('h3'); h.innerText='Enter nickname'; h.style.marginTop='0';
  const inp = document.createElement('input'); inp.style.width='300px'; inp.style.padding='8px'; inp.autofocus=true;
  const ok = document.createElement('button'); ok.style.padding='6px 12px'; ok.style.marginLeft='8px'; ok.innerText='OK';
  card.appendChild(h); card.appendChild(inp); card.appendChild(document.createElement('br')); card.appendChild(document.createElement('br')); card.appendChild(ok);
  modal.appendChild(card); document.body.appendChild(modal);

  // state
  const socket = io(window.location.origin);
  const players = {};
  const items = {};
  let meId = null;

  // Three setup
  const THREE = window.THREE;
  if (!THREE) { topLeft.innerText = 'Three.js not loaded'; return; }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth/window.innerHeight, 0.1, 1000);
  camera.position.set(0,15,25);
  const renderer = new THREE.WebGLRenderer({ antialias:true }); renderer.setSize(window.innerWidth, window.innerHeight);
  root.appendChild(renderer.domElement);

  const ambient = new THREE.AmbientLight(0xffffff, 0.6); scene.add(ambient);
  const dir = new THREE.DirectionalLight(0xffffff, 0.6); dir.position.set(5,10,7); scene.add(dir);

  const gmat = new THREE.MeshStandardMaterial({ color:'#2b2b2b' });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200,200), gmat); ground.rotation.x = -Math.PI/2; scene.add(ground);

  const localGroup = new THREE.Group(); scene.add(localGroup);
  const otherGroups = {};
  const itemMeshes = {};

  function makePlayerMesh(){
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2,3,1.2), new THREE.MeshStandardMaterial({ color: '#4477ff' })); body.position.y = 1.5; g.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.2,1.2,1.2), new THREE.MeshStandardMaterial({ color: '#ffcc99' })); head.position.y = 3.4; g.add(head);
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.6,1.4,0.6), new THREE.MeshStandardMaterial({ color:'#333' })); leftLeg.position.set(-0.5,0.7,0); g.add(leftLeg);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.6,1.4,0.6), new THREE.MeshStandardMaterial({ color:'#333' })); rightLeg.position.set(0.5,0.7,0); g.add(rightLeg);
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.6,2,0.6), new THREE.MeshStandardMaterial({ color: '#777' })); leftArm.position.set(-1.6,2,0); g.add(leftArm);
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.6,2,0.6), new THREE.MeshStandardMaterial({ color: '#777' })); rightArm.position.set(1.6,2,0); rightArm.name = 'rightArm'; g.add(rightArm);
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.9,0.4,0.3), new THREE.MeshStandardMaterial({ color:'#111' })); gun.position.set(0.9, -0.6, 0); rightArm.add(gun);
    return g;
  }

  function updateScene(){
    Object.keys(players).forEach(id=>{
      const p = players[id];
      let g;
      if (id === meId) {
        // ensure local player's mesh exists as a child of localGroup
        g = localGroup.children[0];
        if (!g){ g = makePlayerMesh(); localGroup.add(g); }
      } else {
        g = otherGroups[id];
        if (!g){ g = makePlayerMesh(); scene.add(g); otherGroups[id] = g; }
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
        // ensure gun stays aligned (gun is child of rightArm)
        const gun = rightArm.children.find(c=>c.geometry && c.geometry.parameters && c.geometry.parameters.width===0.9);
        if (gun){ gun.position.set(0.9, -0.6, 0); }
      }
    });

    Object.keys(items).forEach(id=>{
      const it = items[id];
      if (!itemMeshes[id]){ const m = new THREE.Mesh(new THREE.BoxGeometry(0.8,0.8,0.8), new THREE.MeshStandardMaterial({ color:'#ffcc00' })); scene.add(m); itemMeshes[id] = m; }
      itemMeshes[id].position.set(it.x, 0.4, it.z);
    });
    Object.keys(itemMeshes).forEach(id=>{ if (!items[id]){ scene.remove(itemMeshes[id]); delete itemMeshes[id]; } });
    // remove groups for players that left
    Object.keys(otherGroups).forEach(id=>{ if (!players[id]){ scene.remove(otherGroups[id]); delete otherGroups[id]; } });
  }

  // UI elements: health bars and leaderboard
  const hpBars = {};
  const itemBars = {};
  const leaderboard = document.createElement('div'); leaderboard.style.position='fixed'; leaderboard.style.right='10px'; leaderboard.style.top='10px'; leaderboard.style.background='rgba(0,0,0,0.5)'; leaderboard.style.color='#fff'; leaderboard.style.padding='8px'; leaderboard.style.borderRadius='6px'; leaderboard.style.zIndex=60; document.body.appendChild(leaderboard);

  function ensureHpBar(id){
    if (hpBars[id]) return hpBars[id];
    const el = document.createElement('div'); el.style.position='absolute'; el.style.width='80px'; el.style.height='8px'; el.style.background='rgba(0,0,0,0.6)'; el.style.border='1px solid #333'; el.style.borderRadius='4px'; el.style.overflow='hidden'; el.style.zIndex=70; const inner = document.createElement('div'); inner.style.height='100%'; inner.style.background='linear-gradient(90deg,#ff4444,#44ff44)'; el.appendChild(inner); document.body.appendChild(el); hpBars[id]={el,inner}; return hpBars[id];
  }
  function ensureItemBar(id){ if (itemBars[id]) return itemBars[id]; const el = document.createElement('div'); el.style.position='absolute'; el.style.width='60px'; el.style.height='6px'; el.style.background='rgba(0,0,0,0.6)'; el.style.border='1px solid #333'; el.style.borderRadius='4px'; el.style.overflow='hidden'; el.style.zIndex=65; const inner = document.createElement('div'); inner.style.height='100%'; inner.style.background='#ffcc00'; el.appendChild(inner); document.body.appendChild(el); itemBars[id]={el,inner}; return itemBars[id]; }

  function projectToScreen(pos){ const v = pos.clone(); v.project(camera); const x = (v.x*0.5 + 0.5)*window.innerWidth; const y = ( -v.y*0.5 + 0.5)*window.innerHeight; return { x,y }; }

  // Mobile joysticks
  const joystickRadius = 60;
  let leftTouchId = null, rightTouchId = null;
  let leftOrigin = null, rightOrigin = null;
  let leftVec = { x:0, y:0 }, rightVec = { x:0, y:0 };
  let firingInterval = null;

  // create joystick DOM
  function makeJoystick(side){
    const wrap = document.createElement('div'); wrap.style.position='fixed'; wrap.style.bottom='30px'; wrap.style.width=(joystickRadius*2+10)+'px'; wrap.style.height=(joystickRadius*2+10)+'px'; wrap.style.zIndex=90; wrap.style.touchAction='none';
    if (side==='left'){ wrap.style.left='30px'; } else { wrap.style.right='30px'; }
    const outer = document.createElement('div'); outer.style.width=(joystickRadius*2)+'px'; outer.style.height=(joystickRadius*2)+'px'; outer.style.borderRadius='50%'; outer.style.background='rgba(0,0,0,0.25)'; outer.style.position='absolute'; outer.style.left='5px'; outer.style.top='5px';
    const knob = document.createElement('div'); knob.style.width=(joystickRadius)+'px'; knob.style.height=(joystickRadius)+'px'; knob.style.borderRadius='50%'; knob.style.background='rgba(255,255,255,0.3)'; knob.style.position='absolute'; knob.style.left=(joystickRadius/2)+'px'; knob.style.top=(joystickRadius/2)+'px';
    outer.appendChild(knob); wrap.appendChild(outer); document.body.appendChild(wrap);
    return { wrap, outer, knob };
  }

  const leftJoystick = makeJoystick('left');
  const rightJoystick = makeJoystick('right');
  // detect touch-capable device
  const isMobile = (('ontouchstart' in window) || (navigator.maxTouchPoints && navigator.maxTouchPoints>0));
  // show joysticks only on mobile
  leftJoystick.wrap.style.display = isMobile ? 'block' : 'none';
  rightJoystick.wrap.style.display = isMobile ? 'block' : 'none';

  // red target indicator for right joystick
  const targetDot = document.createElement('div'); targetDot.style.position='absolute'; targetDot.style.width='18px'; targetDot.style.height='18px'; targetDot.style.borderRadius='50%'; targetDot.style.background='rgba(255,0,0,0.8)'; targetDot.style.zIndex=85; targetDot.style.pointerEvents='none'; targetDot.style.display='none'; document.body.appendChild(targetDot);

  const projectiles = [];

  function spawnLocalProjectile(originVec3, dirVec3){
    const geom = new THREE.SphereGeometry(0.12,8,8);
    const mat = new THREE.MeshBasicMaterial({ color:0xff3333 });
    const m = new THREE.Mesh(geom, mat);
    m.position.copy(originVec3);
    scene.add(m);
    projectiles.push({ mesh: m, vel: dirVec3.clone().multiplyScalar(80), life: 2.5 });
  }

  // touch handlers
  function handleTouchStart(e){
    for (const t of Array.from(e.changedTouches)){
      const x = t.clientX, y = t.clientY;
      // left half -> left joystick
      if (x < window.innerWidth/2 && leftTouchId===null){
        leftTouchId = t.identifier; leftOrigin = { x, y }; leftVec = { x:0, y:0 };
        leftJoystick.wrap.style.display = 'block'; leftJoystick.wrap.style.left = (leftOrigin.x - joystickRadius -5)+'px'; leftJoystick.wrap.style.top = (leftOrigin.y - joystickRadius -5)+'px';
      } else if (x >= window.innerWidth/2 && rightTouchId===null){
        rightTouchId = t.identifier; rightOrigin = { x, y }; rightVec = { x:0, y:0 };
        rightJoystick.wrap.style.display = 'block'; rightJoystick.wrap.style.left = (rightOrigin.x - joystickRadius -5)+'px'; rightJoystick.wrap.style.top = (rightOrigin.y - joystickRadius -5)+'px';
        // show target
        targetDot.style.display='block'; targetDot.style.left = (x-9)+'px'; targetDot.style.top = (y-9)+'px';
        // start continuous fire
        if (!firingInterval){
          firingInterval = setInterval(()=>{ doShoot(); }, 300);
        }
      }
    }
    e.preventDefault();
  }

  function handleTouchMove(e){
    for (const t of Array.from(e.changedTouches)){
      const x = t.clientX, y = t.clientY;
      if (t.identifier === leftTouchId && leftOrigin){
        let dx = x - leftOrigin.x, dy = y - leftOrigin.y; const d = Math.sqrt(dx*dx+dy*dy);
        const max = joystickRadius; if (d > max){ dx = dx*(max/d); dy = dy*(max/d); }
        leftJoystick.outer.children[0].style.transform = `translate(${dx}px, ${dy}px)`;
        // movement: map to world forward/back and left/right (z/x)
        leftVec = { x: dx/max, y: -dy/max };
      } else if (t.identifier === rightTouchId && rightOrigin){
        let dx = x - rightOrigin.x, dy = y - rightOrigin.y; const d = Math.sqrt(dx*dx+dy*dy);
        const max = joystickRadius; if (d > max){ dx = dx*(max/d); dy = dy*(max/d); }
        rightJoystick.outer.children[0].style.transform = `translate(${dx}px, ${dy}px)`;
        rightVec = { x: dx/max, y: -dy/max };
        // update lastAim by projecting the screen point to ground
        const sx = rightOrigin.x + dx; const sy = rightOrigin.y + dy;
        const ndcX = (sx / window.innerWidth) * 2 - 1; const ndcY = - (sy / window.innerHeight) * 2 + 1;
        raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
        const plane = new THREE.Plane(new THREE.Vector3(0,1,0), 0);
        const pt = new THREE.Vector3(); raycaster.ray.intersectPlane(plane, pt);
        if (pt){ lastAim = { x: pt.x, y: pt.y, z: pt.z }; targetDot.style.left = (sx-9)+'px'; targetDot.style.top = (sy-9)+'px'; }
      }
    }
    e.preventDefault();
  }

  function handleTouchEnd(e){
    for (const t of Array.from(e.changedTouches)){
      if (t.identifier === leftTouchId){ leftTouchId = null; leftOrigin = null; leftJoystick.outer.children[0].style.transform='translate(0px,0px)'; }
      if (t.identifier === rightTouchId){ rightTouchId = null; rightOrigin = null; rightJoystick.outer.children[0].style.transform='translate(0px,0px)'; targetDot.style.display='none'; if (firingInterval){ clearInterval(firingInterval); firingInterval = null; } }
    }
    e.preventDefault();
  }

  if (isMobile) {
    window.addEventListener('touchstart', handleTouchStart, { passive:false });
    window.addEventListener('touchmove', handleTouchMove, { passive:false });
    window.addEventListener('touchend', handleTouchEnd, { passive:false });
  }

  // perform shooting action (shared for mouse and touch)
  function doShoot(){
    if (!meId || !players[meId]) return;
    const p = players[meId];
    const origin = new THREE.Vector3(p.x, (p.y||0)+2.2, p.z);
    const aim = new THREE.Vector3(lastAim.x, lastAim.y, lastAim.z);
    const dirVec = aim.clone().sub(origin).normalize();
    spawnLocalProjectile(origin, dirVec);
    socket && socket.emit('shoot', { origin: { x: origin.x, y: origin.y, z: origin.z }, dir: { x: dirVec.x, y: dirVec.y, z: dirVec.z }, range: 200 });
  }

  // input and aim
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

  // game loop
  let last = performance.now();
  function tick(){
    const now = performance.now();
    const dt = (now-last)/1000; last = now;
    if (meId && players[meId]){
      const p = players[meId];
      let speed = 6 + (p.upgrades && p.upgrades.speed? p.upgrades.speed:0);
      let moved = false;
      // keyboard movement
      if (keys['w']){ p.z -= speed*dt; moved = true; }
      if (keys['s']){ p.z += speed*dt; moved = true; }
      if (keys['a']){ p.x -= speed*dt; moved = true; }
      if (keys['d']){ p.x += speed*dt; moved = true; }
      // mobile joystick movement (leftVec: x left/right, y forward/back)
      if (leftVec && (Math.abs(leftVec.x) > 0.05 || Math.abs(leftVec.y) > 0.05)){
        p.x += leftVec.x * speed * dt * 1.2;
        p.z += leftVec.y * speed * dt * 1.2;
        moved = true;
      }
      const dx = lastAim.x - p.x; const dz = lastAim.z - p.z;
      const rotY = Math.atan2(dx, dz);
      p.rotY = rotY;
      p.aim = lastAim;
      if (moved || true){ socket && socket.emit('update', { x:p.x, z:p.z, y: p.y||0, rotY: p.rotY, aim: p.aim }); }
    }
    requestAnimationFrame(tick);
  }

  // shooting on mouse down (left button)
  window.addEventListener('mousedown', (e)=>{
    if (e.button !== 0) return;
    if (!meId || !players[meId]) return;
    const p = players[meId];
    // origin: slightly in front of player chest
    const origin = { x: p.x, y: (p.y||0)+2.2, z: p.z };
    const dirVec = new THREE.Vector3(lastAim.x - origin.x, lastAim.y - origin.y, lastAim.z - origin.z).normalize();
    const dir = { x: dirVec.x, y: dirVec.y, z: dirVec.z };
    socket && socket.emit('shoot', { origin, dir, range: 200 });
  });

  function animate(){
    requestAnimationFrame(animate);
    updateScene();
    // follow local player
    const p = players[meId];
    if (p){ camera.position.lerp(new THREE.Vector3(p.x, (p.y||0)+12, (p.z||0)+20), 0.12); camera.lookAt(new THREE.Vector3(p.x, (p.y||0)+2, p.z)); }
    // update hp bars and leaderboard
    // update player hp bars
    Object.keys(players).forEach(id=>{
      const pl = players[id];
      const mesh = (id===meId) ? (localGroup.children[0]) : otherGroups[id];
      if (!mesh) return;
      const topPos = new THREE.Vector3(mesh.position.x, mesh.position.y + 4.5, mesh.position.z);
      const screen = projectToScreen(topPos);
      const hb = ensureHpBar(id);
      hb.el.style.left = (screen.x - 40) + 'px';
      hb.el.style.top = (screen.y - 20) + 'px';
      const hpPct = Math.max(0, Math.min(1, (pl.hp||0)/100));
      hb.inner.style.width = (hpPct*100) + '%';
    });
    // update items bars
    Object.keys(items).forEach(id=>{
      const it = items[id];
      const pos = new THREE.Vector3(it.x, 1.2, it.z);
      const screen = projectToScreen(pos);
      const ib = ensureItemBar(id);
      ib.el.style.left = (screen.x - 30) + 'px';
      ib.el.style.top = (screen.y - 12) + 'px';
      const pct = Math.max(0, Math.min(1, (it.hp||10)/10));
      ib.inner.style.width = (pct*100) + '%';
    });

    // leaderboard
    const list = Object.values(players).sort((a,b)=> (b.kills||0) - (a.kills||0));
    leaderboard.innerHTML = '<b>Leaderboard</b><br/>' + list.map(p=>`${p.nick} (${p.kills||0})`).join('<br/>');

    // crown for top player
    if (list.length>0){
      const top = list[0];
      const topMesh = (top.id===meId) ? (localGroup.children[0]) : otherGroups[top.id];
      if (topMesh){
        // create crown element over top player's head if not exists
        if (!topMesh.userData.crownEl){
          const c = document.createElement('div'); c.innerText='👑'; c.style.position='absolute'; c.style.fontSize='20px'; c.style.zIndex=80; document.body.appendChild(c); topMesh.userData.crownEl = c;
        }
        const crown = topMesh.userData.crownEl;
        const screen = projectToScreen(new THREE.Vector3(topMesh.position.x, topMesh.position.y + 5.5, topMesh.position.z));
        crown.style.left = (screen.x - 10) + 'px'; crown.style.top = (screen.y - 36) + 'px';
      }
    }

    renderer.render(scene, camera);
  }

  // pickup and buy handlers
  window.addEventListener('keydown', e=>{ if (e.key.toLowerCase()==='e'){ if (!meId) return; const p = players[meId]; if (!p) return; Object.values(items).forEach(it=>{ const dx = p.x-it.x; const dz = p.z-it.z; if (Math.sqrt(dx*dx+dz*dz) < 3){ socket && socket.emit('pickup', it.id); } }); } });
  window.addEventListener('click', (e)=>{ const el = e.target; if (el && el.dataset && el.dataset.buy){ socket && socket.emit('buy', el.dataset.buy); } });

  // handle resize
  window.addEventListener('resize', ()=>{ camera.aspect = window.innerWidth/window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });

  // connect after nick
  ok.addEventListener('click', start);
  inp.addEventListener('keydown', e=>{ if (e.key==='Enter') start(); });

  function start(){
    const nick = inp.value || ('Player'+Math.floor(Math.random()*1000));
    modal.parentNode && modal.parentNode.removeChild(modal);
    socket = io();
    socket.emit('register', { nick });
    socket.on('init', (data)=>{
      meId = data.id; Object.assign(players, data.players || {}); Object.assign(items, data.items || {});
      if (data.players && data.players[data.id]){ topLeft.innerText = 'Health: '+data.players[data.id].hp+' Money: $'+data.players[data.id].money; }
      // start loops
      tick(); animate();
    });
    socket.on('shotResult', (r)=>{
      // optional feedback
    });
    socket.on('state', (s)=>{ Object.keys(players).forEach(k=>delete players[k]); Object.assign(players, s.players || {}); Object.keys(items).forEach(k=>delete items[k]); Object.assign(items, s.items || {}); if (meId && players[meId]){ topLeft.innerText = 'Health: '+players[meId].hp+' Money: $'+players[meId].money; } });
    socket.on('itemSpawn', it=>{ items[it.id]=it; });
    socket.on('itemPicked', ({id})=>{ delete items[id]; });
    socket.on('bought', r=>{ if (r.ok && meId && players[meId]){ players[meId].money = r.money; topLeft.innerText = 'Health: '+players[meId].hp+' Money: $'+players[meId].money; } });
    // handle being hit
    socket.on('hit', (d)=>{
      if (d && d.hp !== undefined && meId && players[meId]){ players[meId].hp = d.hp; topLeft.innerText = 'Health: '+players[meId].hp+' Money: $'+players[meId].money; }
    });
    socket.on('playerKilled', ({ victim, killer })=>{
      // brief notification
      console.log('playerKilled', victim, killer);
    });
  }

})();
