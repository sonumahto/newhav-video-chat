'use strict';

const $ = id => document.getElementById(id);

let token = sessionStorage.getItem('newhavToken'),
    socket,
    stream,
    pc,
    active = false,
    paired = false,
    register = false,
    epoch = 0,
    pending = [];

const iceServers = [
  {
    urls: "stun:stun.relay.metered.ca:80"
  },
  {
    urls: "turn:global.relay.metered.ca:80",
    username: "YOUR_USERNAME",
    credential: "YOUR_CREDENTIAL"
  },
  {
    urls: "turn:global.relay.metered.ca:80?transport=tcp",
    username: "YOUR_USERNAME",
    credential: "YOUR_CREDENTIAL"
  },
  {
    urls: "turn:global.relay.metered.ca:443",
    username: "YOUR_USERNAME",
    credential: "YOUR_CREDENTIAL"
  },
  {
    urls: "turns:global.relay.metered.ca:443?transport=tcp",
    username: "YOUR_USERNAME",
    credential: "YOUR_CREDENTIAL"
  }
];
