/* LiveAuction: frontend only. Data lives in arrays/objects, saved to localStorage. */
const KEY = 'liveauction-v1';
const $ = s => document.querySelector(s);
const money = n => '$' + Number(n).toLocaleString('en-US');
// Escape user text before putting it in HTML (prevents script injection)
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const now = () => new Date().toLocaleString();

// Sample data. end_time / start_time are timestamps in milliseconds.
function seed() {
  const t = Date.now();
  const lot = (id, title, description, price, mins, status = 'active') => ({
    id, title, description, start_price: price, current_price: price, status,
    start_time: status === 'scheduled' ? t + mins * 60000 : t,
    end_time: t + (status === 'scheduled' ? mins + 10 : mins) * 60000,
    bids_count: 0, participants: [], winner: ''
  });
  return {
    auctions: [
      lot(1, 'Vintage Rolex Daytona', '1964 chronograph in excellent condition', 15000, 120),
      lot(2, 'Banksy Original Artwork', 'Original street art piece', 30000, 240),
      lot(3, 'Antique Teak Writing Desk', 'Restored colonial-era desk', 800, 90),
      lot(4, 'Signed Cricket Bat', 'Display piece with certificate', 500, 3, 'scheduled')
    ],
    bids: [], chat: [], bidders: [], notes: [], feed: [], reactions: {},
    users: [{ name: 'Admin', email: 'admin@liveauction.com', password: 'admin123', role: 'admin' }],
    user: null, dark: false, room: 1
  };
}
let db;
try { db = JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { db = seed(); }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {} };

const lotById = id => db.auctions.find(a => a.id == id);
const bidsFor = id => db.bids.filter(b => b.auction_id == id).sort((a, b) => b.amount - a.amount);
const me = () => db.user && db.bidders.find(b => b.email === db.user.email);
const isAdmin = () => db.user?.role === 'admin';
const step = a => Math.max(10, Math.round(a.start_price * 0.02));
const minBid = a => a.bids_count ? a.current_price + step(a) : a.start_price;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.style.display = 'block';
  clearTimeout(t.timer); t.timer = setTimeout(() => t.style.display = 'none', 3000);
}
// Notification for one bidder (to = email) or everyone (to = '')
function notify(text, to = '') {
  db.notes.unshift({ text, to, time: now() });
  db.notes.length = Math.min(db.notes.length, 60);
  if (!to || to === db.user?.email) toast(text);
}
const log = text => { db.feed.unshift({ text, time: now() }); db.feed.length = Math.min(db.feed.length, 40); };

function placeBid(a, amount, name, email) {
  if (a.status !== 'active') return toast('This auction is not open for bids.');
  if (!Number.isFinite(amount) || amount < minBid(a)) return toast('Bid at least ' + money(minBid(a)));
  const top = bidsFor(a.id)[0];
  if (top) {
    top.status = 'outbid';
    if (top.email && top.email !== email) notify('You were outbid on ' + a.title, top.email);
  }
  db.bids.push({ id: Date.now() + Math.random(), auction_id: a.id, bidder_name: name, email, amount, timestamp: now(), status: 'winning' });
  a.current_price = amount; a.bids_count++;
  if (!a.participants.includes(name)) a.participants.push(name);
  if (a.end_time - Date.now() < 30000) a.end_time = Date.now() + 30000; // anti-sniping
  log(`${name} bid ${money(amount)} on ${a.title}`);
}
function endAuction(a) {
  a.status = 'ended'; a.end_time = Date.now();
  const top = bidsFor(a.id)[0];
  if (top) { top.status = 'won'; a.winner = top.bidder_name; if (top.email) notify('You won ' + a.title + '!', top.email); }
  notify(a.title + (top ? ` sold to ${top.bidder_name} for ${money(top.amount)}` : ' ended with no bids'));
}

/* ---------- Views ---------- */
const pages = {
  dashboard: ['Dashboard', 'gauge'], 'live-auction': ['Live Auction', 'gavel'], schedule: ['Schedule', 'calendar'],
  'register-bidder': ['Register Bidder', 'user-plus'], 'my-bids': ['My Bids', 'hand'], chat: ['Live Chat', 'comments'],
  notifications: ['Notifications', 'bell'], admin: ['Admin Panel', 'shield-halved'], reports: ['Reports', 'chart-column'], login: ['Login / Register', 'right-to-bracket']
};
const timer = a => `<span data-timer="${a.id}">${timeLeft(a)}</span>`;
function timeLeft(a) {
  if (a.status === 'ended') return 'Ended';
  if (a.status === 'paused') return 'Paused';
  const s = Math.max(0, Math.ceil(((a.status === 'scheduled' ? a.start_time : a.end_time) - Date.now()) / 1000));
  return [s / 3600, s / 60 % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':');
}
const list = (arr, fn, empty) => arr.length ? arr.map(fn).join('') : `<p>${empty}</p>`;
const table = (head, rows) => `<div class="wide"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.join('')}</table></div>`;
const card = a => `<div class="card"><span class="tag">${a.status}</span><h3>${esc(a.title)}</h3><div class="big">${money(a.current_price)}</div>
  <p>${a.bids_count} bids, ${a.participants.length} bidders. ${timer(a)}</p><button data-a="enter" data-id="${a.id}">Enter room</button></div>`;
const feedItem = f => `<div class="item">${esc(f.text)}<br><small>${f.time}</small></div>`;
const myNotes = () => db.notes.filter(n => !n.to || n.to === db.user?.email);
const stat = (label, value) => `<div class="card"><div class="big">${value}</div>${label}</div>`;
const chatBox = id => `<div class="card"><h2>Live chat</h2><div class="scroll" id="msgs">${list(db.chat.filter(m => m.auction_id == id),
  m => `<div class="item"><b>${esc(m.username)}</b> ${esc(m.message)} <small>${m.timestamp}</small></div>`, 'Say hello to the room.')}</div>
  <form id="chatForm" class="row"><input id="msg" placeholder="Type a message" required maxlength="200"><button>Send</button></form></div>`;
const lotPicker = () => `<select id="pick" aria-label="Choose auction">${db.auctions.map(a => `<option value="${a.id}" ${a.id == db.room ? 'selected' : ''}>${esc(a.title)}</option>`)}</select>`;

const views = {
  dashboard: () => `<div class="grid">${stat('Active auctions', db.auctions.filter(a => a.status === 'active').length)}${stat('Total bids', db.bids.length)}
    ${stat('Registered bidders', db.bidders.length)}${stat('Value of leading bids', money(db.auctions.filter(a => a.bids_count).reduce((s, a) => s + a.current_price, 0)))}</div>
    <h2>Live now</h2><div class="grid">${list(db.auctions.filter(a => a.status === 'active'), card, 'No live auctions. Check the schedule.')}</div>
    <div class="card"><h2>Bid activity</h2><div class="scroll">${list(db.feed, feedItem, 'No bids yet.')}</div></div>`,

  'live-auction': () => {
    const a = lotById(db.room) || db.auctions[0];
    if (!a) return '<p>No auctions yet. An admin can create one.</p>';
    const off = a.status !== 'active' ? 'disabled' : '', top = bidsFor(a.id)[0];
    return `<div class="row">${lotPicker()}<span class="tag">${a.status}</span></div><div class="room"><div>
      <div class="card stage"><h2>${esc(a.title)}</h2><p>${esc(a.description)}</p><div class="clock">${timer(a)}</div>
      <p>${a.bids_count ? 'Current bid' : 'Starting price'}</p><div class="clock big">${money(a.current_price)}</div>
      <p>${a.status === 'ended' ? 'Winner: ' + esc(a.winner || 'none') : top ? 'Leading: ' + esc(top.bidder_name) : 'Be the first to bid'}</p>
      <div class="row">${[1, 2, 5].map(n => `<button data-a="quick" data-n="${n}" ${off}>Bid ${money(minBid(a) + step(a) * (n - 1))}</button>`).join('')}</div>
      <form id="bidForm" class="row"><input id="amount" type="number" min="${minBid(a)}" placeholder="Min ${minBid(a)}" required><button ${off}>Place bid</button></form>
      <div class="row">${['👏', '🔥', '😮'].map(r => `<button class="alt" data-a="react" data-r="${r}">${r} ${db.reactions[a.id + r] || 0}</button>`).join('')}</div></div>
      <div class="card"><h2>Bid history</h2><div class="scroll">${list(bidsFor(a.id), b => `<div class="item"><b>${money(b.amount)}</b> ${esc(b.bidder_name)} <small>${b.timestamp}</small></div>`, 'No bids yet.')}</div></div></div>
      <div>${chatBox(a.id)}<div class="card"><h2>Bidder activity</h2><div class="scroll">${list(db.feed, feedItem, 'Quiet for now.')}</div></div></div></div>`;
  },

  schedule: () => `<div class="row"><input id="search" placeholder="Search auctions"><select id="filter" aria-label="Status"><option value="">All statuses</option><option>active</option><option>scheduled</option><option>paused</option><option>ended</option></select></div>
    ${table(['Auction', 'Status', 'Starts', 'Time left / until start', 'Price', ''], db.auctions.map(a => `<tr class="lot" data-status="${a.status}"><td>${esc(a.title)}</td><td>${a.status}</td><td>${new Date(a.start_time).toLocaleString()}</td><td>${timer(a)}</td><td>${money(a.current_price)}</td><td><button data-a="enter" data-id="${a.id}">View</button></td></tr>`))}`,

  'register-bidder': () => {
    if (!db.user) return `<div class="card"><p>Log in first, then register as a bidder.</p><a class="btn" href="#login">Log in</a></div>`;
    const b = me() || {};
    return `<div class="card"><h2>${b.id ? 'Update your details' : 'Register to bid'}</h2><form id="bidderForm" class="stack">
      <input id="bname" placeholder="Full name" required value="${esc(b.name || db.user.name)}"><input value="${esc(db.user.email)}" disabled aria-label="Email">
      <input id="phone" placeholder="Phone (10 digits)" pattern="[0-9]{10}" required value="${esc(b.phone || '')}">
      <label><input type="checkbox" id="terms" required> I accept the auction terms</label><button>${b.id ? 'Save changes' : 'Register'}</button></form></div>`;
  },

  'my-bids': () => {
    if (!me()) return `<div class="card"><p>Register as a bidder to see your bids.</p><a class="btn" href="#register-bidder">Register</a></div>`;
    const mine = db.bids.filter(b => b.email === db.user.email).reverse();
    const row = b => `<tr><td>${esc(lotById(b.auction_id)?.title || 'Removed')}</td><td>${money(b.amount)}</td><td>${b.status}</td><td>${b.timestamp}</td></tr>`;
    const sec = (title, arr) => `<div class="card"><h2>${title}</h2>${arr.length ? table(['Auction', 'Amount', 'Status', 'Time'], arr.map(row)) : '<p>Nothing here yet.</p>'}</div>`;
    return sec('My live bids', mine.filter(b => b.status === 'winning' && lotById(b.auction_id)?.status !== 'ended')) + sec('Won items', mine.filter(b => b.status === 'won')) + sec('Bid history', mine)
      + `<div class="card"><h2>Notifications</h2>${list(myNotes().slice(0, 5), feedItem, 'No alerts yet.')}</div>`;
  },

  chat: () => `<div class="row">${lotPicker()}</div>${chatBox(db.room)}`,
  notifications: () => `<div class="card">${list(myNotes(), feedItem, 'No alerts yet. Bid on a lot to get updates.')}</div>`,

  admin: () => {
    if (!isAdmin()) return `<div class="card"><p>Admin only. Demo login: admin@liveauction.com / admin123</p><a class="btn" href="#login">Log in</a></div>`;
    const btn = (act, id, label) => `<button data-a="${act}" data-id="${id}">${label}</button> `;
    return `<div class="card"><h2>Add auction</h2><form id="newForm" class="row"><input id="ntitle" placeholder="Title" required><input id="ndesc" placeholder="Description" required>
      <input id="nprice" type="number" min="1" placeholder="Start price" required><input id="nmins" type="number" min="1" placeholder="Duration (min)" required><input id="ndelay" type="number" min="0" placeholder="Starts in (min)"><button>Add auction</button></form></div>
      <div class="card"><h2>Manage auctions</h2>${table(['Auction', 'Status', 'Time', 'Bids', 'Actions'], db.auctions.map(a => `<tr><td>${esc(a.title)}</td><td>${a.status}</td><td>${timer(a)}</td><td>${a.bids_count}</td><td>
      ${a.status === 'active' ? btn('stop', a.id, 'Stop') + btn('extend', a.id, '+2 min') + btn('winner', a.id, 'Announce winner') : btn('start', a.id, a.status === 'ended' ? 'Restart' : 'Start')}${btn('delete', a.id, 'Delete')}</td></tr>`))}</div>
      <div class="card"><h2>Manage bids</h2>${table(['Bidder', 'Auction', 'Amount', ''], db.bids.slice(-20).reverse().map(b => `<tr><td>${esc(b.bidder_name)}</td><td>${esc(lotById(b.auction_id)?.title || '')}</td><td>${money(b.amount)}</td><td>${lotById(b.auction_id)?.status === 'ended' ? '' : btn('removeBid', b.id, 'Remove')}</td></tr>`))}</div>
      <form id="announceForm" class="row"><input id="announce" placeholder="Announcement to all bidders" required><button>Announce</button></form>
      <button class="alt" data-a="reset">Reset demo data</button>`;
  },

  reports: () => {
    const max = Math.max(1, ...db.auctions.map(a => a.bids_count));
    const sold = db.auctions.filter(a => a.status === 'ended' && a.winner);
    const revenue = sold.reduce((s, a) => s + a.current_price, 0);
    return `<div class="grid">${stat('Revenue from sold lots', money(revenue))}${stat('Lots sold', sold.length)}${stat('Average bids per lot', (db.bids.length / (db.auctions.length || 1)).toFixed(1))}</div>
      <div class="card"><h2>Bid analytics</h2>${db.auctions.map(a => `<div class="item">${esc(a.title)}: ${a.bids_count} bids<div class="bar" style="width:${a.bids_count / max * 100}%"></div></div>`).join('')}</div>
      <div class="card"><h2>Auction report</h2>${table(['Auction', 'Status', 'Start', 'Current / final', 'Winner'], db.auctions.map(a => `<tr><td>${esc(a.title)}</td><td>${a.status}</td><td>${money(a.start_price)}</td><td>${money(a.current_price)}</td><td>${esc(a.winner || '-')}</td></tr>`))}</div>
      <button data-a="csv">Export CSV</button> <button data-a="print">Export PDF</button>`;
  },

  login: () => db.user ? `<div class="card"><p>Signed in as ${esc(db.user.name)}.</p><button data-a="logout">Log out</button></div>` :
    `<div class="grid"><div class="card"><h2>Log in</h2><form id="loginForm" class="stack"><input id="lemail" type="email" placeholder="Email" required><input id="lpass" type="password" placeholder="Password" required><button>Log in</button></form></div>
    <div class="card"><h2>Create account</h2><form id="signupForm" class="stack"><input id="sname" placeholder="Name" required><input id="semail" type="email" placeholder="Email" required><input id="spass" type="password" placeholder="Password (6+ characters)" minlength="6" required><button>Create account</button></form></div></div>`
};

let shown = '';
function render() {
  const page = views[location.hash.slice(1)] ? location.hash.slice(1) : 'dashboard';
  // Keep what the user is typing when live updates redraw the page
  const kept = page === shown ? [...document.querySelectorAll('#view input[id], #search, #filter')].map(i => [i.id, i.value, i.checked]) : [];
  const focus = document.activeElement?.id;
  shown = page;
  document.body.classList.toggle('dark', db.dark);
  $('#nav').innerHTML = Object.entries(pages).map(([k, [n, i]]) => `<li><a href="#${k}" class="${k === page ? 'on' : ''}"><i class="fa fa-${i}"></i>${n}</a></li>`).join('');
  $('#title').textContent = pages[page][0];
  $('#who').innerHTML = db.user ? esc(db.user.name) : '<a class="btn" href="#login">Log in</a>';
  $('#badge').textContent = myNotes().length || '';
  $('#view').innerHTML = views[page]();
  kept.forEach(([id, v, c]) => { const el = document.getElementById(id); if (el) { el.value = v; el.checked = c; } });
  if (focus) document.getElementById(focus)?.focus();
  const m = $('#msgs'); if (m) m.scrollTop = m.scrollHeight;
  applyFilter();
}
function applyFilter() {
  const q = $('#search')?.value.toLowerCase(), f = $('#filter')?.value;
  document.querySelectorAll('.lot').forEach(r => r.hidden = !r.textContent.toLowerCase().includes(q) || (f && r.dataset.status !== f));
}
const update = () => { save(); render(); };
function userBid(amount) {
  if (!me()) { location.hash = db.user ? 'register-bidder' : 'login'; return toast('Log in and register as a bidder to bid.'); }
  placeBid(lotById(db.room) || db.auctions[0], amount, me().name, db.user.email);
  update();
}

/* ---------- Events ---------- */
document.addEventListener('click', e => {
  if (e.target.closest('#menu')) return $('#sidebar').classList.toggle('open');
  if (e.target.closest('#nav a')) $('#sidebar').classList.remove('open');
  const el = e.target.closest('[data-a]'); if (!el) return;
  const { a: act, id, n, r } = el.dataset, lot = lotById(id), room = lotById(db.room) || db.auctions[0];
  if (act === 'theme') db.dark = !db.dark;
  if (act === 'enter') { db.room = +id; location.hash = 'live-auction'; }
  if (act === 'quick') return userBid(minBid(room) + step(room) * (n - 1));
  if (act === 'react') db.reactions[room.id + r] = (db.reactions[room.id + r] || 0) + 1;
  if (act === 'logout') db.user = null;
  if (act === 'start') {
    if (lot.status === 'ended') { // restart as a fresh round
      db.bids = db.bids.filter(b => b.auction_id !== lot.id);
      Object.assign(lot, { current_price: lot.start_price, bids_count: 0, participants: [], winner: '' });
    }
    const left = lot.status === 'paused' ? lot.remaining : 600000;
    Object.assign(lot, { status: 'active', start_time: Date.now(), end_time: Date.now() + left });
    notify(lot.title + ' is now live');
  }
  if (act === 'stop') { lot.remaining = lot.end_time - Date.now(); lot.status = 'paused'; notify(lot.title + ' was paused'); }
  if (act === 'extend') { lot.end_time += 120000; notify(lot.title + ' extended by 2 minutes'); }
  if (act === 'winner') endAuction(lot);
  if (act === 'delete') {
    if (el.textContent !== 'Confirm delete') { el.textContent = 'Confirm delete'; return; }
    db.auctions = db.auctions.filter(x => x !== lot); db.bids = db.bids.filter(b => b.auction_id !== lot.id);
  }
  if (act === 'removeBid') {
    const bid = db.bids.find(b => b.id == id), x = lotById(bid.auction_id);
    db.bids = db.bids.filter(b => b !== bid);
    const top = bidsFor(x.id)[0];
    if (top) top.status = 'winning';
    x.current_price = top ? top.amount : x.start_price; x.bids_count--;
    x.participants = [...new Set(bidsFor(x.id).map(b => b.bidder_name))];
  }
  if (act === 'reset') { db = seed(); }
  if (act === 'csv') {
    // Quote every cell and neutralise spreadsheet formulas
    const cell = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const rows = [['Auction', 'Status', 'Start price', 'Current price', 'Bids', 'Winner'], ...db.auctions.map(a => [a.title, a.status, a.start_price, a.current_price, a.bids_count, a.winner])];
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([rows.map(r => r.map(cell)).join('\n')], { type: 'text/csv' })), download: 'auction-report.csv' });
    return link.click();
  }
  if (act === 'print') return print();
  update();
});

document.addEventListener('submit', e => {
  e.preventDefault();
  const v = id => document.getElementById(id).value.trim(), f = e.target.id;
  if (f === 'bidForm') { const amt = Number(v('amount')); e.target.reset(); return userBid(amt); }
  if (f === 'chatForm') {
    if (!db.user) return toast('Log in to chat.');
    if (v('msg')) db.chat.push({ id: Date.now(), auction_id: db.room, username: db.user.name, message: v('msg'), timestamp: new Date().toLocaleTimeString() });
  }
  if (f === 'signupForm') {
    const email = v('semail').toLowerCase();
    if (db.users.some(u => u.email === email)) return toast('That email already has an account. Log in instead.');
    db.user = { name: v('sname'), email, password: v('spass'), role: 'bidder' };
    db.users.push(db.user); location.hash = 'register-bidder';
  }
  if (f === 'loginForm') {
    const u = db.users.find(u => u.email === v('lemail').toLowerCase() && u.password === v('lpass'));
    if (!u) return toast('Email or password is incorrect.');
    db.user = u; location.hash = u.role === 'admin' ? 'admin' : 'dashboard';
  }
  if (f === 'bidderForm') {
    const data = { name: v('bname'), phone: v('phone') };
    if (me()) Object.assign(me(), data);
    else db.bidders.push({ id: Date.now(), email: db.user.email, registration_date: now(), ...data });
    toast('Bidder details saved.');
  }
  if (f === 'newForm') {
    const price = +v('nprice'), start = Date.now() + (+v('ndelay') || 0) * 60000;
    db.auctions.push({ id: Date.now(), title: v('ntitle'), description: v('ndesc'), start_price: price, current_price: price, start_time: start, end_time: start + v('nmins') * 60000,
      status: start > Date.now() ? 'scheduled' : 'active', bids_count: 0, participants: [], winner: '' });
  }
  if (f === 'announceForm') notify('Announcement: ' + v('announce'));
  if (['chatForm', 'newForm', 'announceForm'].includes(f)) e.target.reset();
  update();
});
document.addEventListener('change', e => {
  if (e.target.id === 'pick') { db.room = +e.target.value; update(); }
  if (e.target.id === 'filter') applyFilter();
});
document.addEventListener('input', e => { if (e.target.id === 'search') applyFilter(); });
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
// Sync between two open tabs (each tab shares the same login)
addEventListener('storage', e => { if (e.key === KEY && e.newValue) { db = JSON.parse(e.newValue); render(); } });

/* ---------- Simulated real-time ---------- */
let ticks = 0;
setInterval(() => {
  let changed = false;
  db.auctions.forEach(a => {
    if (a.status === 'scheduled' && Date.now() >= a.start_time) { a.status = 'active'; notify(a.title + ' is now live'); changed = true; }
    if (a.status === 'active' && Date.now() >= a.end_time) { endAuction(a); changed = true; }
  });
  const live = db.auctions.filter(a => a.status === 'active' && a.end_time - Date.now() > 45000);
  if (++ticks % 12 === 0 && live.length) { // a simulated rival bids
    const a = live[Math.floor(Math.random() * live.length)];
    placeBid(a, minBid(a), ['John Smith', 'Priya R', 'Arun K', 'Meera S'][Math.floor(Math.random() * 4)], '');
    changed = true;
  }
  if (changed) { save(); if (document.activeElement?.tagName !== 'SELECT') render(); }
  document.querySelectorAll('[data-timer]').forEach(el => { const a = lotById(el.dataset.timer); if (a) el.textContent = timeLeft(a); });
}, 1000);
render();
