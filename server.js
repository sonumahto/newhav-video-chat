const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: false },
  maxHttpBufferSize: 1e5,
  pingInterval: 25000,
  pingTimeout: 20000
});
const PORT = process.env.PORT || 3000;
const queue = [];
const partners = new Map();
const reports = [];
const lastAction = new Map();

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(rateLimit({ windowMs: 60 * 1000, limit: 180, standardHeaders: true, legacyHeaders: false }));
app.use(express.static('public', { extensions: ['html'] }));
app.get('/health', (_req, res) => res.json({ ok: true, service: 'aura-video-chat' }));
// Serve TURN ICE configuration from the server so provider credentials are not exposed in browser code.
app.get('/api/ice-servers', async (_req, res) => {
  const credentialUrl = process.env.METERED_TURN_CREDENTIAL_URL;
  if (!credentialUrl) {
    return res.status(503).json({ error: 'TURN is not configured yet.' });
  }
  try {
    const response = await fetch(credentialUrl, { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`TURN provider returned HTTP ${response.status}`);
    const iceServers = await response.json();
    if (!Array.isArray(iceServers) || iceServers.length === 0) {
      throw new Error('TURN provider returned an invalid ICE server list');
    }
    res.set('Cache-Control', 'no-store');
    return res.json({ iceServers });
  } catch (error) {
    console.error('Unable to load TURN ICE servers:', error.message);
    return res.status(502).json({ error: 'Unable to load TURN configuration.' });
  }
});
app.get('*', (_req, res) => res.sendFile(require('path').join(__dirname, 'public', 'index.html')));

function onlineCount(){ return io.engine.clientsCount; }
function broadcastCount(){ io.emit('online-count', onlineCount()); }
function removeFromQueue(id){
  const i=queue.indexOf(id); if(i!==-1) queue.splice(i,1);
}
function detach(id, notify=true){
  removeFromQueue(id);
  const other=partners.get(id);
  partners.delete(id);
  if(other){
    partners.delete(other);
    const peer=io.sockets.sockets.get(other);
    if(peer && notify) peer.emit('peer-left');
  }
}
function allowed(socket, key, cooldown=700){
  const now=Date.now(), prev=lastAction.get(`${socket.id}:${key}`)||0;
  if(now-prev<cooldown) return false;
  lastAction.set(`${socket.id}:${key}`,now); return true;
}
function joinQueue(socket){
  if(partners.has(socket.id)) return;
  removeFromQueue(socket.id);
  while(queue.length){
    const otherId=queue.shift();
    const other=io.sockets.sockets.get(otherId);
    if(!other || otherId===socket.id || partners.has(otherId)) continue;
    partners.set(socket.id,otherId); partners.set(otherId,socket.id);
    socket.emit('matched',{peerId:otherId,initiator:true});
    other.emit('matched',{peerId:socket.id,initiator:false});
    return;
  }
  queue.push(socket.id);
  socket.emit('queued');
}
io.on('connection', socket => {
  broadcastCount();
  socket.on('join-queue',()=>{
    if(!allowed(socket,'queue')) return;
    joinQueue(socket);
  });
  socket.on('next',()=>{
    if(!allowed(socket,'next',300)) return;
    detach(socket.id,true);
  });
  socket.on('leave',()=>detach(socket.id,true));
  socket.on('signal',({to,data}={})=>{
    if(!to || partners.get(socket.id)!==to || !data || typeof data!=='object') return;
    const target=io.sockets.sockets.get(to);
    if(target) target.emit('signal',{from:socket.id,data});
  });
  socket.on('chat-message',({message}={})=>{
    if(!allowed(socket,'chat',250) || typeof message!=='string') return;
    const clean=message.trim().slice(0,500);
    const other=partners.get(socket.id);
    if(!clean || !other) return;
    io.to(other).emit('chat-message',{message:clean});
  });
  socket.on('report',({reason}={})=>{
    const other=partners.get(socket.id);
    if(!other || typeof reason!=='string' || !reason.trim()) return;
    reports.push({at:new Date().toISOString(),reporter:socket.id,reported:other,reason:reason.trim().slice(0,500)});
    // Reports are intentionally kept in memory only. Configure durable, access-controlled moderation storage before public production use.
    socket.emit('reported');
    detach(socket.id,true);
  });
  socket.on('disconnect',()=>{detach(socket.id,true);lastAction.forEach((_v,k)=>{if(k.startsWith(socket.id+':'))lastAction.delete(k);});broadcastCount();});
});

server.listen(PORT,'0.0.0.0',()=>console.log(`Aura server listening on ${PORT}`));