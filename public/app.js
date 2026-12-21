'use strict';const $=id=>document.getElementById(id);let token=sessionStorage.getItem('newhavToken'),socket,stream,pc,active=false,paired=false,register=false,epoch=0,pending=[];let iceServers = [
  {
    urls: "stun:stun.l.google.com:19302"
  }
];

async function loadIceServers() {
  const response = await fetch('/api/turn', {
    headers: {
      Authorization: 'Bearer ' + token
    }
  });

  if (!response.ok) {
    throw new Error('TURN configuration unavailable');
  }

  const servers = await response.json();

  if (!Array.isArray(servers) || servers.length === 0) {
    throw new Error('Invalid TURN configuration');
  }

  iceServers = servers;
}
    // {
    //   urls: "stun:stun.relay.metered.ca:80",
    // },
    // {
    //   urls: "turn:global.relay.metered.ca:80",
    //   username: "8d70e4bc04f998dba74cf21b",
    //   credential: "rLqMi2tMMvOvLAag",
    // },
    // {
    //   urls: "turn:global.relay.metered.ca:80?transport=tcp",
    //   username: "8d70e4bc04f998dba74cf21b",
    //   credential: "rLqMi2tMMvOvLAag",
    // },
    // {
    //   urls: "turn:global.relay.metered.ca:443",
    //   username: "8d70e4bc04f998dba74cf21b",
    //   credential: "rLqMi2tMMvOvLAag",
    // },
    // {
    //   urls: "turns:global.relay.metered.ca:443?transport=tcp",
    //   username: "8d70e4bc04f998dba74cf21b",
    //   credential: "rLqMi2tMMvOvLAag",
    // }
        function status(t){$('status').textContent=t;}function bubble(t,k='system'){const d=document.createElement('div');d.className='bubble '+k;d.textContent=t;$('messages').append(d);$('messages').scrollTop=$('messages').scrollHeight}function controls(){$('start').disabled=active;$('next').disabled=!active;$('stop').disabled=!active;$('mute').disabled=!stream;$('camera').disabled=!stream;$('report').disabled=!paired;$('message').disabled=!paired;$('send').disabled=!paired}function reset(){epoch++;paired=false;pending=[];if(pc){pc.close();pc=null}$('remote').srcObject=null;$('partner').textContent='Stranger';controls()}function stopMedia(){stream?.getTracks().forEach(t=>t.stop());stream=null;$('local').srcObject=null}function stop(){active=false;reset();socket?.emit('stop');stopMedia();controls();status('Stopped.')}async function api(url,body){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),j=await r.json();if(!r.ok)throw Error(j.error||'Request failed');return j}function show(name){$('auth').classList.add('hide');$('app').classList.remove('hide');$('logout').classList.remove('hide');$('who').textContent=name;connect()}$('toggleAuth').onclick=()=>{register=!register;$('authTitle').textContent=register?'Create NewHav account':'Welcome to NewHav';$('authSubmit').textContent=register?'Sign up':'Log in';$('toggleAuth').textContent=register?'Already registered? Log in':'Create an account'};$('authForm').onsubmit=async e=>{e.preventDefault();$('authError').textContent='';try{const j=await api(register?'/api/register':'/api/login',{username:$('username').value.trim(),password:$('password').value});token=j.token;sessionStorage.setItem('newhavToken',token);show(j.username)}catch(err){$('authError').textContent=err.message}};$('logout').onclick=()=>{stop();socket?.disconnect();sessionStorage.removeItem('newhavToken');token=null;$('app').classList.add('hide');$('auth').classList.remove('hide');$('logout').classList.add('hide');$('who').textContent=''};async function peer(myEpoch){if(pc)return;await loadIceServers();
if (epoch !== myEpoch) return;pc=new RTCPeerConnection({iceServers});const p=pc;stream?.getTracks().forEach(t=>p.addTrack(t,stream));p.onicecandidate=e=>{if(e.candidate&&epoch===myEpoch)socket.emit('signal',{type:'candidate',candidate:e.candidate})};p.ontrack=e=>{if(epoch!==myEpoch)return;$('remote').srcObject=e.streams[0];$('remote').play().catch(()=>status('Tap remote video to play'))};p.onconnectionstatechange=()=>{if(epoch===myEpoch&&p.connectionState==='connected')status('Video connected');if(epoch===myEpoch&&p.connectionState==='failed')status('Connection failed. TURN may be required.')}}async function flush(){for(const c of pending.splice(0))await pc.addIceCandidate(c)}function connect(){socket?.disconnect();socket=io({auth:{token}});socket.on('connect',()=>{status('Ready');if(active)socket.emit('find')});socket.on('connect_error',e=>status(e.message));socket.on('disconnect',()=>{reset();status('Disconnected. Reconnecting...')});socket.on('searching',()=>{reset();status('Searching for a stranger...')});socket.on('matched',async d=>{reset();paired=true;controls();$('partner').textContent=d.partner;status('Matched with '+d.partner);bubble('Matched with '+d.partner);const v=epoch;try{await peer(v);if(d.initiator){const offer=await pc.createOffer();if(epoch!==v)return;await pc.setLocalDescription(offer);socket.emit('signal',{type:'offer',sdp:pc.localDescription})}}catch(e){status(e.message)}});socket.on('signal',async d=>{const v=epoch;try{if(!paired)return;await peer(v);if(epoch!==v)return;if(d.type==='offer'){await pc.setRemoteDescription(d.sdp);await flush();const answer=await pc.createAnswer();await pc.setLocalDescription(answer);socket.emit('signal',{type:'answer',sdp:pc.localDescription})}else if(d.type==='answer'){await pc.setRemoteDescription(d.sdp);await flush()}else if(d.type==='candidate'){if(pc.remoteDescription)await pc.addIceCandidate(d.candidate);else pending.push(d.candidate)}}catch(e){status('WebRTC: '+e.message)}});socket.on('partner-left',()=>{reset();status('Partner left. Press Next.');bubble('Partner disconnected')});socket.on('chat',m=>bubble(m.from+': '+m.text));socket.on('chat-sent',t=>bubble(t,'me'));socket.on('reported',()=>{reset();status('Report submitted')})}$('start').onclick=async()=>{try{if(!navigator.mediaDevices?.getUserMedia)throw Error('HTTPS or localhost required');stream=await navigator.mediaDevices.getUserMedia({video:true,audio:true});$('local').srcObject=stream;active=true;controls();socket.emit('find')}catch(e){status(e.message)}};$('next').onclick=()=>{reset();socket.emit('next')};$('stop').onclick=stop;$('mute').onclick=()=>{const t=stream?.getAudioTracks()[0];if(t){t.enabled=!t.enabled;$('mute').textContent=t.enabled?'🎙 Mute':'🔇 Unmute'}};$('camera').onclick=()=>{const t=stream?.getVideoTracks()[0];if(t){t.enabled=!t.enabled;$('camera').textContent=t.enabled?'📷 Camera off':'📷 Camera on'}};$('report').onclick=()=>{const reason=prompt('Reason for report?','Inappropriate behavior');if(reason===null)return;socket.emit('report',reason);active=false;reset();stopMedia();controls()};$('chatForm').onsubmit=e=>{e.preventDefault();const t=$('message').value.trim();if(t&&paired){socket.emit('chat',t);$('message').value=''}};$('remote').onclick=()=>$('remote').play().catch(()=>{});(async()=>{if(!token)return;try{const r=await fetch('/api/me',{headers:{Authorization:'Bearer '+token}});if(!r.ok)throw Error();show((await r.json()).username)}catch{sessionStorage.removeItem('newhavToken')}})();
