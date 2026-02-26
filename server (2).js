const http = require('http');
const fs   = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = process.env.PORT || 3000;

const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.writeHead(200); res.end('OK'); return; }
  const file = path.join(__dirname, 'game.html');
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('game.html not found'); return; }
    res.writeHead(200, {'Content-Type':'text/html','Cache-Control':'no-cache'});
    res.end(data);
  });
});

const wss = new WebSocket.Server({ server });
let players = {}, sharedWorld = { baseSlots:{}, mutations:{} }, nextId = 1;

function broadcast(msg, exceptId) {
  const str = JSON.stringify(msg);
  wss.clients.forEach(c => {
    if (c.readyState === WebSocket.OPEN && c._playerId !== exceptId) c.send(str);
  });
}
const broadcastAll = msg => broadcast(msg, null);

wss.on('connection', ws => {
  const id = 'p' + (nextId++);
  ws._playerId = id;
  console.log(`[+] ${id} connected (${wss.clients.size} online)`);
  ws.send(JSON.stringify({ type:'welcome', id, players:Object.values(players), world:sharedWorld }));

  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    switch (msg.type) {
      case 'join':
        players[id] = { id, name:msg.name||('Player'+id), emoji:msg.emoji||'🐧', x:0, z:50, yaw:0, coins:0, admin:!!msg.admin };
        broadcast({ type:'playerJoined', player:players[id] }, id);
        console.log(`  ✅ ${players[id].name} joined${players[id].admin?' [ADMIN]':''}`);
        break;
      case 'move':
        if (players[id]) { players[id].x=msg.x; players[id].z=msg.z; players[id].yaw=msg.yaw; }
        broadcast({ type:'playerMoved', id, x:msg.x, z:msg.z, yaw:msg.yaw }, id);
        break;
      case 'chat':
        broadcastAll({ type:'chat', id, name:players[id]?.name||id, text:msg.text });
        break;
      case 'updateCoins':
        if (players[id]) players[id].coins = msg.coins;
        break;
      case 'placeSlot':
        if (!sharedWorld.baseSlots[id]) sharedWorld.baseSlots[id] = new Array(20).fill(null);
        sharedWorld.baseSlots[id][msg.slot] = msg.brainrot;
        broadcast({ type:'slotUpdated', pid:id, slot:msg.slot, brainrot:msg.brainrot });
        break;
      case 'upgradeSlot':
        if (sharedWorld.baseSlots[id]?.[msg.slot]) {
          sharedWorld.baseSlots[id][msg.slot].upgradeLevel = (sharedWorld.baseSlots[id][msg.slot].upgradeLevel||0)+1;
          broadcast({ type:'slotUpgraded', pid:id, slot:msg.slot, level:sharedWorld.baseSlots[id][msg.slot].upgradeLevel });
        }
        break;
      case 'adminCmd':
        if (players[id]?.admin) {
          broadcastAll({ type:'adminCmd', cmd:msg.cmd, data:msg.data, from:players[id].name });
          console.log(`[ADMIN] ${players[id].name} -> ${msg.cmd}`);
        }
        break;
    }
  });

  ws.on('close', () => {
    console.log(`[-] ${id} (${players[id]?.name||'?'}) left (${wss.clients.size} online)`);
    delete players[id];
    broadcastAll({ type:'playerLeft', id });
  });
  ws.on('error', err => console.error(`[WS] ${id} error:`, err.message));
});

// World events every 5 min
const EVENTS = [
  {name:'Mutation Storm',type:'mutationStorm'},{name:'Coin Surge',type:'coinSurge'},
  {name:'Speed Frenzy',type:'speedFrenzy'},{name:'Mega Wave',type:'megaWave'},
  {name:'Rarity Boost',type:'rarityBoost'},
];
setInterval(() => {
  const ev = EVENTS[Math.floor(Math.random()*EVENTS.length)];
  broadcastAll({ type:'worldEvent', event:ev });
  console.log(`[EVENT] ${ev.name}`);
}, 5*60*1000);

// Divine every 10 min
setInterval(() => { broadcastAll({type:'divineSpawn'}); }, 10*60*1000);

// Keep-alive ping (stops Render free tier sleeping)
setInterval(() => wss.clients.forEach(c => { if(c.readyState===WebSocket.OPEN) c.ping(); }), 25*1000);

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n=== BRAINROT ESCAPE SERVER ===');
  console.log('Port:', PORT);
  if (process.env.RENDER_EXTERNAL_URL) {
    console.log('Render URL:', process.env.RENDER_EXTERNAL_URL);
  } else {
    try {
      const nets = require('os').networkInterfaces();
      let ip = 'localhost';
      for (const n of Object.keys(nets))
        for (const net of nets[n])
          if (net.family==='IPv4'&&!net.internal) { ip=net.address; break; }
      console.log('Local URL: http://' + ip + ':' + PORT);
    } catch(e) {}
  }
  console.log('Admin code: BRAINROT_ADMIN');
  console.log('==============================\n');
});
