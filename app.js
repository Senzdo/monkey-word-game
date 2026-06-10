// ปลดล็อกขีดจำกัด 6 แท็บของบราวเซอร์ ให้เปิดเทสต์กี่หน้าก็ได้
const socket = io({ transports: ['websocket'] });

let myUsername = '';
let myIcon = '🐵'; 
let currentRoom = '';
let myId = '';
let lockedChar = '';
let selectedTime = 5;
let selectedMaxPlayers = 3;

// ==========================================
// 🔑 ระบบ Login / Register 
// ==========================================
function toggleAuthMode() {
    const regSec = document.getElementById('register-section');
    const logSec = document.getElementById('login-section');
    const msg = document.getElementById('auth-error-msg');
    msg.innerText = ''; 
    
    if (regSec.style.display === 'none') {
        regSec.style.display = 'block';
        logSec.style.display = 'none';
    } else {
        regSec.style.display = 'none';
        logSec.style.display = 'block';
    }
}

function togglePassword(inputId, iconElement) {
    const pwdInput = document.getElementById(inputId);
    if (pwdInput.type === 'password') {
        pwdInput.type = 'text';
        iconElement.innerText = '🙈'; 
    } else {
        pwdInput.type = 'password';
        iconElement.innerText = '👁️';
    }
}

function handleFileUpload(event) {
    const file = event.target.files[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
        document.getElementById('auth-error-msg').innerText = 'ขนาดรูปใหญ่เกินไปเจี๊ยก! (ห้ามเกิน 2MB)';
        return;
    }

    const reader = new FileReader();
    reader.onload = function(e) {
        const base64Image = e.target.result;
        myIcon = base64Image; 
        
        const uploadBox = document.getElementById('custom-upload-box');
        uploadBox.innerHTML = `<img src="${base64Image}" style="width: 100%; height: 100%; border-radius: 20px; object-fit: cover;">`;
        uploadBox.style.border = 'none';
    };
    reader.readAsDataURL(file);
}

function renderIcon(iconData) {
    if (iconData && iconData.startsWith('data:image')) {
        return `<img src="${iconData}" class="custom-avatar-img" alt="profile">`;
    }
    return iconData;
}

async function registerUser() {
    const user = document.getElementById('reg-username').value.trim();
    const pass = document.getElementById('reg-password').value.trim();
    const msg = document.getElementById('auth-error-msg');
    if (!user || !pass) return msg.innerText = 'กรุณากรอกข้อมูลให้ครบเจี๊ยก! 🍌';

    const res = await fetch('/api/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user, password: pass, icon: myIcon })
    });
    const data = await res.json();
    if (data.error) msg.innerText = data.error;
    else authSuccess(data.username, data.icon);
}

async function loginUser() {
    const user = document.getElementById('log-username').value.trim();
    const pass = document.getElementById('log-password').value.trim();
    const msg = document.getElementById('auth-error-msg');
    if (!user || !pass) return msg.innerText = 'กรุณากรอกข้อมูลให้ครบเจี๊ยก! 🍌';

    const res = await fetch('/api/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user, password: pass })
    });
    const data = await res.json();
    if (data.error) msg.innerText = data.error;
    else authSuccess(data.username, data.icon);
}

function authSuccess(username, icon) {
    myUsername = username;
    myIcon = icon;
    document.getElementById('auth-screen').classList.add('hidden');
    
    const roomSetup = document.getElementById('room-setup-screen');
    roomSetup.classList.remove('hidden'); 
    roomSetup.style.animation = 'none';
    document.getElementById('display-username').innerHTML = `${renderIcon(myIcon)} ${myUsername}`;
}

// ==========================================
// 🎨 ระบบสลับหน้าการ์ดแบบปลอดภัย
// ==========================================
function slideWithAnimation(direction) {
    const setupScreen = document.getElementById('room-setup-screen');
    const creatorsScreen = document.getElementById('creators-screen');
    
    if (direction === 'right') {
        setupScreen.classList.add('hidden');
        creatorsScreen.classList.remove('hidden');
        creatorsScreen.style.animation = 'none'; 
        void creatorsScreen.offsetWidth; 
        creatorsScreen.style.animation = 'slideInRight 0.4s ease-out forwards';
    } else if (direction === 'left') {
        creatorsScreen.classList.add('hidden');
        setupScreen.classList.remove('hidden');
        setupScreen.style.animation = 'none'; 
        void setupScreen.offsetWidth; 
        setupScreen.style.animation = 'slideInLeft 0.4s ease-out forwards';
    }
}

// ==========================================
// 🎮 ระบบหาห้อง และจัดการห้อง
// ==========================================
function setTime(sec, btn) { selectedTime = sec; document.querySelectorAll('.time-btn').forEach(b => b.classList.remove('active')); btn.classList.add('active'); }
function setMaxPlayers(num, btn) { selectedMaxPlayers = num; document.querySelectorAll('.player-btn').forEach(b => b.classList.remove('active')); btn.classList.add('active'); }

function createRoom() {
    const code = document.getElementById('create-code').value.trim();
    if (!code) return document.getElementById('error-msg').innerText = 'กรุณาตั้งรหัสห้องครับ 🍌';
    document.getElementById('error-msg').innerText = ''; 
    socket.emit('createRoom', { roomCode: code, playerName: myUsername, icon: myIcon, timeLimit: selectedTime, maxPlayers: selectedMaxPlayers });
}

function playWithBot() {
    socket.emit('createBotRoom', { playerName: myUsername, icon: myIcon, timeLimit: selectedTime });
}

function joinRoom() {
    const code = document.getElementById('join-code').value.trim();
    if (!code) return document.getElementById('error-msg').innerText = 'กรุณาใส่รหัสห้องครับ 🍌';
    document.getElementById('error-msg').innerText = ''; 
    socket.emit('joinRoom', { roomCode: code, playerName: myUsername, icon: myIcon, joinMethod: 'ผ่านรหัส' });
}

function leaveRoom() {
    socket.emit('leaveRoom');
    document.getElementById('lobby-screen').classList.add('hidden');
    document.getElementById('game-screen').classList.add('hidden'); 
    document.getElementById('room-setup-screen').classList.remove('hidden');
    currentRoom = '';
}

function exitGame() {
    socket.emit('leaveRoom');
    document.getElementById('epic-winner-popup').classList.add('hidden');
    document.getElementById('lobby-screen').classList.add('hidden'); 
    document.getElementById('game-screen').classList.add('hidden'); 
    document.getElementById('room-setup-screen').classList.remove('hidden');
    currentRoom = '';
}

socket.on('roomUpdate', (data) => {
    const me = data.players.find(p => p.id === socket.id);
    if (!me) return; 

    currentRoom = data.roomID; 
    document.getElementById('room-setup-screen').classList.add('hidden');
    document.getElementById('creators-screen').classList.add('hidden');
    document.getElementById('lobby-screen').classList.remove('hidden');
    document.getElementById('lobby-title').innerText = `รอฝูงลิง (${data.players.length}/${data.maxPlayers}) [รหัส: ${data.roomCode}]`;
    
    const list = document.getElementById('players-list');
    list.innerHTML = '';
    
    let isMeLeader = false;

    data.players.forEach((p, index) => {
        if (p.id === socket.id) {
            myId = p.id;
            isMeLeader = p.isLeader; 
        }
        
        const row = document.createElement('div');
        row.className = 'player-row';

        if (p.id === socket.id) {
            row.style.border = '3px solid var(--green)';
            row.style.backgroundColor = '#F1F8E9';
        }

        const methodTag = `<span class="method-tag">(${p.joinMethod})</span>`;
        let statusDisplay = p.isLeader ? '👑 หัวหน้า' : (p.id === 'BOT' ? '🤖 บอท' : '🐵 สมาชิก');
        if (p.id !== 'BOT' && p.state === 'scoreboard') {
            statusDisplay += ' <span style="color:var(--red); font-weight:bold; font-size:0.85rem;">(อยู่หน้าสรุปผล)</span>';
        }
        
        row.innerHTML = `
            <div style="display:flex; align-items:center; gap:10px;">
                <span class="player-number">${index + 1}</span>
                <span><b>${renderIcon(p.icon)} ${p.name}</b> ${methodTag}</span>
            </div>
            <span style="color:var(--orange); font-weight:bold;">${statusDisplay}</span>
        `;
        list.appendChild(row);
    });

    const startBtn = document.getElementById('start-btn');
    if (isMeLeader && data.players.length >= 2) {
        startBtn.disabled = false;
        startBtn.innerText = 'เริ่มเกมเลย!';
        startBtn.style.background = 'var(--green)';
        startBtn.style.color = 'white';
    } else {
        startBtn.disabled = true;
        startBtn.innerText = isMeLeader ? 'รอเพื่อนเข้าห้อง...' : 'รอหัวหน้าห้องเริ่มเกม...';
        startBtn.style.background = 'var(--yellow)';
        startBtn.style.color = 'black';
    }
});

function startGame() { socket.emit('startGame', { roomCode: currentRoom }); }

socket.on('gameStarted', setupTurn);
socket.on('turnUpdate', setupTurn);
socket.on('gameResetRound', setupTurn);

function setupTurn(data) {
    document.getElementById('lobby-screen').classList.add('hidden');
    document.getElementById('game-screen').classList.remove('hidden');
    
    document.getElementById('last-word').innerText = 'คำก่อนหน้า: ' + data.lastWord;
    lockedChar = data.nextLetter;
    document.getElementById('locked-letter').innerText = lockedChar;
    
    const input = document.getElementById('word-input');
    input.value = '';
    document.getElementById('game-warning').innerText = '';
    
    const me = data.players.find(p => p.id === myId);
    if (!me || !me.isAlive) {
        input.disabled = true;
        input.placeholder = "คุณตกรอบแล้ว 💥";
    } else if (data.currentTurnPlayerId === myId) {
        input.disabled = false;
        input.placeholder = "พิมพ์คำต่อไป...";
        input.focus();
    } else {
        input.disabled = true;
        input.placeholder = "รอตาเพื่อนพิมพ์...";
    }
}

socket.on('timerTick', (data) => {
    document.getElementById('speed-bar').style.width = (data.timeLeft / data.totalTime) * 100 + '%';
});

function checkEnter(e) {
    if (e.key === 'Enter') {
        const inputVal = document.getElementById('word-input').value.trim();
        if (inputVal) socket.emit('submitWord', { roomCode: currentRoom, word: lockedChar + inputVal });
    }
}

socket.on('gameError', (msg) => {
    const errorEl = document.getElementById('error-msg');
    const browserErrorEl = document.getElementById('browser-error-msg');

    if (msg === 'ROOM_NOT_FOUND') {
        if(errorEl) { errorEl.innerText = 'ไม่พบห้องนี้!'; setTimeout(() => { if(errorEl.innerText === 'ไม่พบห้องนี้!') errorEl.innerText = ''; }, 4000); }
        if(browserErrorEl) { browserErrorEl.innerText = 'ไม่พบห้องนี้!'; setTimeout(() => { if(browserErrorEl.innerText === 'ไม่พบห้องนี้!') browserErrorEl.innerText = ''; }, 4000); }
    }
    else if (msg === 'ROOM_FULL') { 
        if(errorEl) {
            errorEl.innerText = 'ห้องนี้เต็มแล้ว!';
            setTimeout(() => { if(errorEl.innerText === 'ห้องนี้เต็มแล้ว!') errorEl.innerText = ''; }, 4000);
        }
        if(browserErrorEl) {
            browserErrorEl.innerText = 'ห้องนี้เต็มแล้ว!';
            setTimeout(() => { if(browserErrorEl.innerText === 'ห้องนี้เต็มแล้ว!') browserErrorEl.innerText = ''; }, 4000);
        }
    }
    else if (msg === 'ROOM_PLAYING') {
        if(errorEl) { errorEl.innerText = 'ห้องนี้กำลังเล่นอยู่!'; setTimeout(() => { if(errorEl.innerText === 'ห้องนี้กำลังเล่นอยู่!') errorEl.innerText = ''; }, 4000); }
        if(browserErrorEl) { browserErrorEl.innerText = 'ห้องนี้กำลังเล่นอยู่!'; setTimeout(() => { if(browserErrorEl.innerText === 'ห้องนี้กำลังเล่นอยู่!') browserErrorEl.innerText = ''; }, 4000); }
    }
    else if (msg === 'DUPLICATE_WORD') {
        const warn = document.getElementById('game-warning');
        if(warn) {
            warn.innerText = 'คำนี้ใช้ไปแล้ว!';
            setTimeout(() => warn.innerText = '', 1500);
        }
    } 
    else if (msg === 'WRONG_WORD') {
        const warn = document.getElementById('game-warning');
        if(warn) {
            warn.innerText = 'คำผิด หรือ ไม่มีในดิกชันนารี! (โดนหัก 1 วิ)';
            setTimeout(() => warn.innerText = '', 1500);
        }
    }
});

function openRoomBrowser() {
    document.getElementById('room-browser-modal').classList.remove('hidden');
    socket.emit('fetchPublicRooms');
}

function closeRoomBrowser() { document.getElementById('room-browser-modal').classList.add('hidden'); }

socket.on('updatePublicRooms', (roomsData) => {
    const container = document.getElementById('room-list-container');
    container.innerHTML = '';

    if (roomsData.length === 0) {
        container.innerHTML = '<p style="color:#777; font-weight:bold;">ยังไม่มีคนสร้างห้องเลยครับ 🐒💤</p>';
        return;
    }

    roomsData.forEach(room => {
        container.innerHTML += `
            <div class="room-item">
                <div>
                    <h3 style="margin: 0; color: var(--brown);">👑 ห้องของ: ${room.hostName}</h3>
                    <p style="margin: 5px 0 0 0; font-weight: bold;">รหัส: <span style="color:var(--orange);">${room.roomCode}</span></p>
                    <small>ผู้เล่น: ${room.currentPlayers}/${room.maxPlayers} คน</small>
                </div>
                <button class="btn-main" style="width: auto; padding: 10px 20px; font-size: 1rem; margin: 0;" onclick="joinPublicRoom('${room.roomID}')">Join</button>
            </div>
        `;
    });
});

function joinPublicRoom(targetRoomID) {
    socket.emit('joinRoom', { roomCode: targetRoomID, playerName: myUsername, icon: myIcon, joinMethod: 'ออนไลน์', isRoomID: true });
    closeRoomBrowser();
}

socket.on('epicGameOver', (data) => {
    document.getElementById('game-screen').classList.add('hidden');
    document.getElementById('epic-winner-popup').classList.remove('hidden');
    document.getElementById('win-headline').innerText = data.isDraw ? '🤝 ศึกนี้เสมอ!' : '👑 พญาวานรผู้ชนะ!';
    document.getElementById('epic-winner-name').innerText = data.winnerName;

    const tbody = document.getElementById('leaderboard-body');
    tbody.innerHTML = '';
    data.leaderboard.forEach((p, index) => {
        const tr = document.createElement('tr');
        if (index === 0) tr.style.background = '#FFF8E1'; 
        tr.innerHTML = `
            <td><b>#${index + 1}</b></td>
            <td style="text-align:left;">${renderIcon(p.icon)} ${p.name}</td>
            <td style="color:var(--green); font-weight:bold;">${p.correctWords}</td>
            <td style="color:var(--red); font-weight:bold;">${p.mistakes}</td>
        `;
        tbody.appendChild(tr);
    });
});

function backToLobby() {
    document.getElementById('epic-winner-popup').classList.add('hidden');
    socket.emit('backToLobby', { roomCode: currentRoom });
}

// 💥 อัปเดตเมื่อตัวเองโดนระเบิด (โชว์ไฟกระพริบสีแดงด้วย)
socket.on('playerEliminated', (data) => {
    const popup = document.getElementById('elimination-popup');
    const redFlash = document.getElementById('red-flash-overlay');
    
    popup.classList.remove('hidden');
    redFlash.classList.remove('hidden'); // เปิดไฟแดงกระพริบเตือนภัย
    
    document.getElementById('elimination-msg').innerText = `${data.loserName} โดนระเบิด! 💥`;
    
    setTimeout(() => { 
        popup.classList.add('hidden'); 
        redFlash.classList.add('hidden'); // ปิดไฟแดงเมื่อหมดเวลาป๊อปอัป
    }, 3000);
});