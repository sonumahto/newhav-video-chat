'use strict';
const express=require('express'),http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),helmet=require('helmet'),{rateLimit}=require('express-rate-limit'),{Server}=require('socket.io'),{Pool}=require('pg');
const SECRET=process.env.JWT_SECRET,URL=process.env.DATABASE_URL;
if(!SECRET||SECRET.length<32)throw Error('JWT_SECRET must be at least 32 characters');
if(!URL)throw Error('DATABASE_URL is required; configure your Supabase Postgres connection string on Render');
const pool=new Pool({connectionString:URL,max:5,connectionTimeoutMillis:10000,idleTimeoutMillis:30000});
const app=express(),server=http.createServer(app),io=new Server(server,{maxHttpBufferSize:32000});
app.use(helmet({contentSecurityPolicy:false}));app.use(express.json({limit:'8kb'}));app.use('/api',rateLimit({windowMs:900000,limit:100}));app.use(express.static(path.join(__dirname,'public')));
app.get('/',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
const issue=u=>jwt.sign({sub:u.id},SECRET,{expiresIn:'7d'});
app.get('/api/turn', async (req, res) => {
  res.set('Cache-Control', 'no-store');

  try {
    const bearer = req.headers.authorization || '';
    const token = bearer.replace(/^Bearer /, '');

    const decoded = jwt.verify(token, SECRET);
    const user = await lookup(decoded.sub);

    if (!user) {
      return res.status(401).json({
        error: 'Unauthorized'
      });
    }

    const domain = process.env.METERED_DOMAIN;
    const secret = process.env.METERED_SECRET_KEY;

    if (!domain || !process.env.METERED_TURN_API_KEY) {
      return res.status(503).json({
        error: 'TURN configuration missing'
      });
    }

    const url = new globalThis.URL(
  `https://${domain}/api/v1/turn/credentials`
);

    url.searchParams.set(
  'apiKey',
  process.env.METERED_TURN_API_KEY
);

    const response = await fetch(url, {
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) {
      throw new Error(`Metered API error: ${response.status}`);
    }

    const iceServers = await response.json();

    if (!Array.isArray(iceServers)) {
      throw new Error('Invalid ICE server response');
    }

    res.json(iceServers);

  } catch (error) {
    if (
      error.name === 'JsonWebTokenError' ||
      error.name === 'TokenExpiredError'
    ) {
      return res.status(401).json({
        error: 'Unauthorized'
      });
    }

    console.error('TURN configuration failed:', error.message);

    res.status(503).json({
      error: 'TURN configuration unavailable'
    });
  }
});
const lookup=async id=>(await pool.query('SELECT id,username FROM users WHERE id=$1',[id])).rows[0];
app.post('/api/register',async(req,res)=>{try{const {username,password}=req.body||{};if(typeof username!=='string'||!/^[a-zA-Z0-9_]{3,24}$/.test(username)||typeof password!=='string'||password.length<8||password.length>128)return res.status(400).json({error:'Username must be 3-24 letters, numbers or underscores; password 8-128 characters.'});const id=crypto.randomUUID(),hash=await bcrypt.hash(password,12);await pool.query('INSERT INTO users(id,username,hash) VALUES($1,$2,$3)',[id,username,hash]);res.json({token:issue({id}),username})}catch(e){if(e.code==='23505')return res.status(409).json({error:'Username already exists'});console.error('Registration failed',e);res.status(500).json({error:'Database temporarily unavailable'})}});
app.post('/api/login',async(req,res)=>{try{const {username,password}=req.body||{};if(typeof username!=='string'||typeof password!=='string')return res.status(401).json({error:'Invalid credentials'});const u=(await pool.query('SELECT id,username,hash FROM users WHERE lower(username)=lower($1)',[username])).rows[0];if(!u||!(await bcrypt.compare(password,u.hash)))return res.status(401).json({error:'Invalid credentials'});res.json({token:issue(u),username:u.username})}catch(e){console.error('Login failed',e);res.status(500).json({error:'Database temporarily unavailable'})}});
app.get('/api/me',async(req,res)=>{try{const p=jwt.verify((req.headers.authorization||'').replace(/^Bearer /,''),SECRET),u=await lookup(p.sub);if(!u)return res.status(401).json({error:'Unauthorized'});res.json({username:u.username})}catch(e){res.status(e.name==='JsonWebTokenError'||e.name==='TokenExpiredError'?401:500).json({error:'Unable to authenticate'})}});
async function isBlocked(userA, userB) {
  const result = await pool.query(
    `SELECT 1
     FROM user_blocks
     WHERE
       (blocker_id = $1 AND blocked_id = $2)
       OR
       (blocker_id = $2 AND blocked_id = $1)
     LIMIT 1`,
    [userA, userB]
  );

  return result.rowCount > 0;
}
const sessions=new Map(),queue=[];function dequeue(id){let n;while((n=queue.indexOf(id))!==-1)queue.splice(n,1)}function leave(s){if(!s.peer)return;const other=sessions.get(s.peer);s.peer=null;if(other&&other.peer===s.id){other.peer=null;io.to(other.id).emit('partner-left')}}let matching = false;

async function match() {
  if (matching) return;

  matching = true;

  try {
    for (let i = 0; i < queue.length; i++) {
      const a = sessions.get(queue[i]);

      if (!a || !a.search || a.peer) {
        queue.splice(i--, 1);
        continue;
      }

      for (let j = i + 1; j < queue.length; j++) {
        const b = sessions.get(queue[j]);

        if (!b || !b.search || b.peer) {
          queue.splice(j--, 1);
          continue;
        }

        if (a.userId === b.userId) continue;

        if (await isBlocked(a.userId, b.userId)) {
          continue;
        }

        // Check again after the asynchronous database query.
        if (
          !sessions.has(a.id) ||
          !sessions.has(b.id) ||
          !a.search ||
          !b.search ||
          a.peer ||
          b.peer
        ) {
          continue;
        }

        dequeue(a.id);
        dequeue(b.id);

        a.search = false;
        b.search = false;

        a.peer = b.id;
        b.peer = a.id;

        io.to(a.id).emit('matched', {
          initiator: true,
          partner: b.name
        });

        io.to(b.id).emit('matched', {
          initiator: false,
          partner: a.name
        });

        i = -1;
        break;
      }
    }
  } catch (error) {
    console.error('Matchmaking error:', error);
  } finally {
    matching = false;
  }
}
{while(queue.length>1){const a=sessions.get(queue.shift()),b=sessions.get(queue.shift());if(!a||!b||!a.search||!b.search)continue;a.search=b.search=false;a.peer=b.id;b.peer=a.id;io.to(a.id).emit('matched',{initiator:true,partner:b.name});io.to(b.id).emit('matched',{initiator:false,partner:a.name})}}
io.use(async(socket,next)=>{try{const p=jwt.verify(socket.handshake.auth?.token||'',SECRET),u=await lookup(p.sub);if(!u)throw Error();socket.data.user=u;next()}catch{next(new Error('Authentication required'))}});
io.on('connection',socket=>{const s={id:socket.id,name:socket.data.user.username,userId:socket.data.user.id,peer:null,search:false,last:0};sessions.set(s.id,s);
socket.on('find',()=>{if(s.search||s.peer)return;s.search=true;queue.push(s.id);socket.emit('searching');match()});
socket.on('next',()=>{dequeue(s.id);leave(s);s.search=true;queue.push(s.id);socket.emit('searching');match()});
socket.on('stop',()=>{dequeue(s.id);s.search=false;leave(s);socket.emit('stopped')});
socket.on('signal',d=>{if(s.peer&&d&&['offer','answer','candidate'].includes(d.type)&&JSON.stringify(d).length<24000)io.to(s.peer).emit('signal',d)});
socket.on('chat',text=>{if(!s.peer||typeof text!=='string'||Date.now()-s.last<250)return;const msg=text.trim().slice(0,1000);if(!msg)return;s.last=Date.now();io.to(s.peer).emit('chat',{from:s.name,text:msg});socket.emit('chat-sent',msg)});
socket.on('block', async () => {
  if (!s.peer) return;

  const peer = sessions.get(s.peer);

  if (!peer) return;

  try {
    await pool.query(
      `INSERT INTO user_blocks
       (blocker_id, blocked_id)
       VALUES ($1, $2)
       ON CONFLICT (blocker_id, blocked_id)
       DO NOTHING`,
      [s.userId, peer.userId]
    );

    dequeue(s.id);
    s.search = false;

    leave(s);

    socket.emit('blocked', {
      message: 'User blocked successfully'
    });

    // Recheck the waiting queue for eligible matches.
    void match();

  } catch (error) {
    console.error('Blocking failed:', error);

    socket.emit('block-error', {
      message: 'Unable to block user'
    });
  }
});socket.on('report',async reason=>{if(!s.peer)return;const peer=sessions.get(s.peer);try{await pool.query('INSERT INTO reports(reporter_id,reported_id,reason) VALUES($1,$2,$3)',[s.userId,peer?.userId||null,String(reason||'Inappropriate behavior').slice(0,300)]);leave(s);s.search=false;socket.emit('reported')}catch(e){console.error('Report failed',e);socket.emit('report-error','Unable to save report. Try again.')}});
socket.on('disconnect',()=>{dequeue(s.id);leave(s);sessions.delete(s.id)})});
async function start(){await pool.query('SELECT 1');await pool.query(`CREATE TABLE IF NOT EXISTS users (id UUID PRIMARY KEY, username VARCHAR(24) NOT NULL, hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users (lower(username))');await pool.query(`CREATE TABLE IF NOT EXISTS reports (id BIGSERIAL PRIMARY KEY, reporter_id UUID, reported_id UUID, reason TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('NewHav with persistent Postgres running'))}start().catch(e=>{console.error('Database startup failed',e);process.exit(1)});
