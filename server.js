const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 4532;

app.use(express.static(__dirname + '/public'));

let players = {};
let items = {};
let nextItemId = 1;

function spawnItem() {
  const id = nextItemId++;
  const item = {
    id,
    type: 'boost',
    x: (Math.random() - 0.5) * 40,
    z: (Math.random() - 0.5) * 40,
    hp: 10,
    created: Date.now()
  };
  items[id] = item;
  io.emit('itemSpawn', item);
}

setInterval(() => {
  // broadcast state
  io.emit('state', { players, items });
}, 100);

setInterval(() => {
  // spawn items occasionally
  if (Object.keys(items).length < 6 && Math.random() < 0.6) spawnItem();
}, 5000);

io.on('connection', (socket) => {
  socket.on('register', (data) => {
    const nick = (data.nick || 'Player').substring(0,20);
    players[socket.id] = {
      id: socket.id,
      nick,
      x: 0, z: 0, y:0,
      rotY: 0,
      hp: 100,
      money: 50,
      upgrades: {},
      kills: 0,
      lastSeen: Date.now()
    };
    // send current items to this client
    socket.emit('init', { id: socket.id, players, items });
  });

  socket.on('update', (p) => {
    const pl = players[socket.id];
    if (!pl) return;
    pl.x = p.x; pl.z = p.z; pl.y = p.y || 0; pl.rotY = p.rotY || pl.rotY;
    pl.aim = p.aim || pl.aim;
    pl.lastSeen = Date.now();
  });

  socket.on('pickup', (id) => {
    const item = items[id];
    const pl = players[socket.id];
    if (!item || !pl) return;
    const dx = pl.x - item.x; const dz = pl.z - item.z;
    if (Math.sqrt(dx*dx + dz*dz) < 3) {
      // grant
      pl.money += 20;
      io.emit('itemPicked', { id, by: socket.id });
      delete items[id];
    }
  });

  socket.on('buy', (opt) => {
    const pl = players[socket.id];
    if (!pl) return;
    const catalog = {
      'hpmax': { cost: 50, apply: (p)=>{ p.hp = Math.min(200, p.hp+50); p.upgrades.hpmax = true } },
      'speed': { cost: 40, apply: (p)=>{ p.upgrades.speed = (p.upgrades.speed||0)+1; } }
    };
    const c = catalog[opt];
    if (!c) return;
    if (pl.money >= c.cost) {
      pl.money -= c.cost;
      c.apply(pl);
      socket.emit('bought', { opt, ok: true, money: pl.money });
    } else {
      socket.emit('bought', { opt, ok: false });
    }
  });

  // handle shooting
  socket.on('shoot', (data)=>{
    // data: { origin: {x,y,z}, dir: {x,y,z}, range }
    const shooter = players[socket.id];
    if (!shooter) return;
    const origin = data.origin;
    const dir = data.dir;
    const range = data.range || 100;
    const damage = 34;

    // helper: distance from point to ray
    function distPointToRay(px, py, pz, ox, oy, oz, dx, dy, dz){
      // vector from origin to point
      const vx = px-ox, vy = py-oy, vz = pz-oz;
      // projection length
      const t = vx*dx + vy*dy + vz*dz;
      if (t < 0) return Infinity;
      if (t > range) return Infinity;
      const projx = ox + dx*t, projy = oy + dy*t, projz = oz + dz*t;
      const rx = px-projx, ry = py-projy, rz = pz-projz;
      return Math.sqrt(rx*rx + ry*ry + rz*rz);
    }

    // check players
    Object.keys(players).forEach(id=>{
      if (id === socket.id) return;
      const p = players[id];
      const d = distPointToRay(p.x, p.y+1.5, p.z, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z);
      if (d < 1.5){ // hit
        p.hp -= damage;
        io.to(id).emit('hit', { from: socket.id, hp: p.hp });
        io.to(socket.id).emit('shotResult', { hit: true, target: id });
        if (p.hp <= 0){
          // kill
          shooter.kills = (shooter.kills||0)+1;
          shooter.money += 20;
          p.hp = 100;
          p.x = 0; p.z = 0; p.y = 0; // simple respawn
          io.emit('playerKilled', { victim: id, killer: socket.id });
        }
      }
    });

    // check items
    Object.keys(items).forEach(id=>{
      const it = items[id];
      const d = distPointToRay(it.x, 0.4, it.z, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z);
      if (d < 1.0){
        it.hp = (it.hp||10) - damage;
        if (it.hp <= 0){
          delete items[id];
          io.emit('itemPicked', { id, by: socket.id });
          shooter.money += 10;
        }
      }
    });
  });

  socket.on('disconnect', () => {
    delete players[socket.id];
  });
});

server.listen(PORT, () => console.log('Server listening on', PORT));
