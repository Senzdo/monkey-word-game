const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const checkWord = require('check-word');
const sqlite3 = require('sqlite3').verbose();

const words = checkWord('en');
const app = express();
const server = http.createServer(app);

// 🛑 ปลดล็อกขนาดข้อมูล Socket.io ให้รับได้ 10MB ป้องกันแท็บค้างตอนส่งรูปโปรไฟล์
const io = new Server(server, {
    maxHttpBufferSize: 1e7 
});

app.use(express.json({ limit: '10mb' })); 
app.use(express.urlencoded({ limit: '10mb', extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// 🐵 ระบบ Database SQLite
// ==========================================
const db = new sqlite3.Database('./monkey_gang.db', (err) => {
    if (err) console.error('เชื่อมต่อ DB ผิดพลาด:', err.message);
    else console.log('Connected to SQLite database');
});

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT,
        profile_icon TEXT
    )`);
});

app.post('/api/register', (req, res) => {
    const { username, password, icon } = req.body;
    if (!username || !password || username.trim() === '' || password.trim() === '') {
        return res.status(400).json({ error: 'กรุณากรอกชื่อและรหัสผ่านให้ครบเจี๊ยก!' });
    }

    db.run(`INSERT INTO users (username, password, profile_icon) VALUES (?, ?, ?)`, 
    [username.trim(), password.trim(), icon], function(err) {
        if (err) return res.status(400).json({ error: 'ชื่อลิงนี้มีคนใช้แล้วเจี๊ยก! เปลี่ยนชื่อใหม่นะ' });
        res.json({ success: true, username: username.trim(), icon });
    });
});

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: 'กรุณากรอกข้อมูลให้ครบเจี๊ยก!' });

    db.get(`SELECT * FROM users WHERE username = ? AND password = ?`, 
    [username.trim(), password.trim()], (err, row) => {
        if (!row) return res.status(400).json({ error: 'ชื่อหรือรหัสผ่านผิดเจี๊ยก! ลองใหม่ซิ' });
        res.json({ success: true, username: row.username, icon: row.profile_icon });
    });
});

// ==========================================
// 🎮 ระบบ Game Server (Socket.io)
// ==========================================
const rooms = {};
const startWords = ["APPLE", "BANANA", "CAT", "DOG", "ELEPHANT", "FISH", "GAME", "HORSE", "ICE", "JUMP"];
const botWords = [
    "APPLE","ANT","AXE","ART","ARROW","BANANA","BIRD","BAT","BALL","BEAR",
    "CAT","CAR","COW","CUP","CAKE","DOG","DUCK","DOOR","DEER","DART",
    "ELEPHANT","EAGLE","EGG","EAR","EYE","FISH","FROG","FIRE","FAN","FOX",
    "GAME","GOAT","GOLD","GIRL","GATE","HORSE","HAT","HOUSE","HAIR","HAND",
    "ICE","IGLOO","IRON","ISLAND","IDEA","JUMP","JAR","JUICE","JOKE","JEEP",
    "KITE","KANGAROO","KEY","KING","KICK","LION","LEMON","LAKE","LEAF","LOCK",
    "MONKEY","MOUSE","MOON","MILK","MAP","NEST","NUT","NOSE","NAIL","NAME",
    "ORANGE","OWL","OCEAN","OIL","OVEN","PIG","PANDA","PEN","PARK","PINE",
    "QUEEN","QUIZ","QUICK","QUIET","QUOTE","RABBIT","RAT","ROSE","RING","RAIN",
    "SNAKE","SUN","STAR","SHOE","SNOW","TIGER","TREE","TRAIN","TIME","TENT",
    "UMBRELLA","UNCLE","UNIT","USE","USER","VAN","VASE","VOICE","VIEW","VINE",
    "WATER","WHALE","WIND","WOOD","WALL","XYLOPHONE","XRAY","XENON","XEROX",
    "YAK","YARN","YEAR","YELL","YOGA","ZEBRA","ZOO","ZERO","ZIP","ZONE"
];

function getRandomStartWord() { return startWords[Math.floor(Math.random() * startWords.length)]; }

io.on('connection', (socket) => {
    
    socket.on('createRoom', ({ roomCode, playerName, icon, timeLimit, maxPlayers }) => {
        const roomID = roomCode + '_' + Math.random().toString(36).substring(2, 7);
        setupRoom(roomID, roomCode, timeLimit, maxPlayers);
        joinRoomLogic(socket, roomID, playerName, icon, 'สร้างห้อง');
    });

    socket.on('joinRoom', ({ roomCode, playerName, icon, joinMethod, isRoomID }) => {
        let targetRoom = null;

        if (isRoomID) {
            targetRoom = rooms[roomCode];
            if (!targetRoom) return socket.emit('gameError', 'ROOM_NOT_FOUND');
            if (targetRoom.isPlaying) return socket.emit('gameError', 'ROOM_PLAYING');
            if (targetRoom.players.length >= targetRoom.maxPlayers) return socket.emit('gameError', 'ROOM_FULL');
        } else {
            const matches = Object.values(rooms).filter(r => r.roomCode === roomCode);
            if (matches.length === 0) return socket.emit('gameError', 'ROOM_NOT_FOUND');

            targetRoom = matches.find(r => !r.isPlaying && r.players.length < r.maxPlayers);

            if (!targetRoom) {
                const playingRoom = matches.find(r => r.isPlaying);
                if (playingRoom) return socket.emit('gameError', 'ROOM_PLAYING');
                return socket.emit('gameError', 'ROOM_FULL'); 
            }
        }

        joinRoomLogic(socket, targetRoom.roomID, playerName, icon, joinMethod || 'ผ่านรหัส');
    });

    socket.on('createBotRoom', ({ playerName, icon, timeLimit }) => {
        const roomCode = 'BOT_' + socket.id.substring(0, 5);
        const roomID = roomCode + '_' + Math.random().toString(36).substring(2, 7);
        setupRoom(roomID, roomCode, timeLimit, 2);
        joinRoomLogic(socket, roomID, playerName, icon, 'สร้างห้อง');
        
        rooms[roomID].players.push({ 
            id: 'BOT', name: 'บอทลิงอัจฉริยะ', icon: '🤖', isAlive: true, 
            isLeader: false, correctWords: 0, mistakes: 0, joinMethod: 'ระบบบอท', state: 'lobby'
        });
        io.to(roomID).emit('roomUpdate', { roomCode: rooms[roomID].roomCode, roomID: rooms[roomID].roomID, players: rooms[roomID].players, maxPlayers: 2 });
    });

    socket.on('fetchPublicRooms', () => {
        const publicRooms = [];
        for (const id in rooms) {
            const r = rooms[id];
            if (!r.isPlaying && r.players.length < r.maxPlayers && !r.roomCode.startsWith('BOT_')) {
                const host = r.players.find(p => p.isLeader);
                publicRooms.push({ roomCode: r.roomCode, roomID: r.roomID, hostName: host?.name || 'Unknown', currentPlayers: r.players.length, maxPlayers: r.maxPlayers });
            }
        }
        socket.emit('updatePublicRooms', publicRooms);
    });

    function setupRoom(roomID, roomCode, timeLimit, maxPlayers) {
        rooms[roomID] = { 
            roomID, 
            roomCode, 
            players: [], 
            currentTurn: 0, 
            lastWord: '', 
            usedWords: [], 
            timer: null, 
            botTimeout: null, 
            duration: Number(timeLimit) || 5, 
            timeLeft: 0, 
            isPlaying: false, 
            maxPlayers: Number(maxPlayers) || 3 
        };
    }

    function joinRoomLogic(socket, roomID, playerName, icon, joinMethod) {
        const room = rooms[roomID];
        if (!room) return;

        if (room.players.some(p => p.id === socket.id)) return;

        if (room.isPlaying) return socket.emit('gameError', 'ROOM_PLAYING');
        if (room.players.length >= room.maxPlayers) return socket.emit('gameError', 'ROOM_FULL');

        socket.join(roomID);
        socket.currentRoom = roomID;
        const isLeader = room.players.length === 0;
        
        room.players.push({ 
            id: socket.id, 
            name: playerName, 
            icon: icon, 
            isAlive: true, 
            isLeader: isLeader, 
            correctWords: 0, 
            mistakes: 0, 
            joinMethod: joinMethod, 
            state: 'lobby' 
        });
        
        io.to(roomID).emit('roomUpdate', { 
            roomCode: room.roomCode, 
            roomID: room.roomID, 
            players: room.players, 
            maxPlayers: room.maxPlayers 
        });
    }

    socket.on('startGame', ({ roomCode }) => {
        const room = rooms[roomCode];
        if (!room || room.players.length < 2) return;
        if (room.isPlaying) return; 
        
        room.isPlaying = true;
        room.lastWord = getRandomStartWord();
        room.usedWords = [];
        room.currentTurn = 0;
        room.players.forEach(p => { p.isAlive = true; p.correctWords = 0; p.mistakes = 0; p.state = 'playing'; });
        
        io.to(roomCode).emit('gameStarted', { lastWord: room.lastWord, currentTurnPlayerId: room.players[0].id, nextLetter: room.lastWord.slice(-1).toUpperCase(), players: room.players });
        startCountdown(roomCode);
    });

    socket.on('submitWord', ({ roomCode, word }) => processWord(roomCode, socket.id, word));

    function processWord(roomCode, playerId, word) {
        const room = rooms[roomCode];
        if (!room || !room.isPlaying) return;
        
        const player = room.players[room.currentTurn];
        if (player.id !== playerId || !player.isAlive) return;

        const cleanWord = word.trim().toUpperCase();
        const isBot = playerId === 'BOT';
        
        if (room.usedWords.includes(cleanWord)) {
            player.mistakes++;
            room.timeLeft = Math.max(0, room.timeLeft - 1);
            io.to(roomCode).emit('timerTick', { timeLeft: room.timeLeft, totalTime: room.duration });
            if (!isBot) io.to(playerId).emit('gameError', 'DUPLICATE_WORD');
            return;
        }

        if (cleanWord[0] !== room.lastWord.slice(-1).toUpperCase() || (!isBot && !words.check(cleanWord.toLowerCase()))) {
            player.mistakes++;
            room.timeLeft = Math.max(0, room.timeLeft - 1);
            io.to(roomCode).emit('timerTick', { timeLeft: room.timeLeft, totalTime: room.duration });
            if (!isBot) io.to(playerId).emit('gameError', 'WRONG_WORD');
            return;
        }

        clearInterval(room.timer);
        clearTimeout(room.botTimeout);
        room.usedWords.push(cleanWord);
        room.lastWord = cleanWord;
        player.correctWords++;

        do { room.currentTurn = (room.currentTurn + 1) % room.players.length; } while (!room.players[room.currentTurn].isAlive);

        io.to(roomCode).emit('turnUpdate', { lastWord: room.lastWord, currentTurnPlayerId: room.players[room.currentTurn].id, nextLetter: room.lastWord.slice(-1).toUpperCase(), players: room.players });
        startCountdown(roomCode);
    }

    function startCountdown(roomCode) {
        const room = rooms[roomCode];
        room.timeLeft = room.duration;
        io.to(roomCode).emit('timerTick', { timeLeft: room.timeLeft, totalTime: room.duration });

        if (room.players[room.currentTurn].id === 'BOT') {
            const thinkTime = Math.random() * 1500 + 500;
            room.botTimeout = setTimeout(() => {
                if (!room.isPlaying) return;
                const next = room.lastWord.slice(-1).toUpperCase();
                const possible = botWords.filter(w => w.startsWith(next) && !room.usedWords.includes(w));
                if (possible.length > 0) {
                    processWord(roomCode, 'BOT', possible[Math.floor(Math.random() * possible.length)]);
                } else {
                    room.timeLeft = 0; 
                }
            }, thinkTime);
        }

        room.timer = setInterval(() => {
            room.timeLeft--;
            io.to(roomCode).emit('timerTick', { timeLeft: room.timeLeft, totalTime: room.duration });

            if (room.timeLeft <= 0) {
                clearInterval(room.timer);
                clearTimeout(room.botTimeout);
                
                const loser = room.players[room.currentTurn];
                loser.isAlive = false;
                
                if (loser.id !== 'BOT') {
                    io.to(loser.id).emit('playerEliminated', { loserName: loser.name });
                }

                const alive = room.players.filter(p => p.isAlive);
                
                if (alive.length <= 1) { 
                    room.isPlaying = false;
                    room.players.forEach(p => { p.state = 'scoreboard'; });
                    
                    const sorted = [...room.players].sort((a, b) => {
                        if (b.correctWords !== a.correctWords) return b.correctWords - a.correctWords;
                        return a.mistakes - b.mistakes; 
                    });
                    
                    const topScore = sorted[0].correctWords;
                    const minMistakes = sorted[0].mistakes;
                    const topPlayers = sorted.filter(p => p.correctWords === topScore && p.mistakes === minMistakes);
                    const isDraw = topPlayers.length > 1;

                    io.to(roomCode).emit('epicGameOver', { 
                        winnerName: isDraw ? '🤝 เสมอกัน!' : sorted[0].name, 
                        isDraw: isDraw,
                        leaderboard: sorted 
                    });
                } else {
                    room.lastWord = getRandomStartWord();
                    do { room.currentTurn = (room.currentTurn + 1) % room.players.length; } while (!room.players[room.currentTurn].isAlive);
                    
                    io.to(roomCode).emit('gameResetRound', { lastWord: room.lastWord, currentTurnPlayerId: room.players[room.currentTurn].id, nextLetter: room.lastWord.slice(-1).toUpperCase(), players: room.players });
                    startCountdown(roomCode);
                }
            }
        }, 1000);
    }

    function handleLeaveRoom(socket) {
        const roomID = socket.currentRoom;
        if (!roomID || !rooms[roomID]) return;
        
        const room = rooms[roomID];
        
        room.players = room.players.filter(p => p.id !== socket.id);
        socket.leave(roomID);
        socket.currentRoom = null;

        const humans = room.players.filter(p => p.id !== 'BOT');
        
        if (humans.length === 0) {
            clearInterval(room.timer);
            clearTimeout(room.botTimeout);
            delete rooms[roomID];
        } else {
            if (!room.players.some(p => p.isLeader)) {
                humans[0].isLeader = true; 
            }
            if (room.isPlaying && room.currentTurn >= room.players.length) {
                room.currentTurn = 0;
            }
            
            io.to(roomID).emit('roomUpdate', { 
                roomCode: room.roomCode, 
                roomID: room.roomID, 
                players: room.players, 
                maxPlayers: room.maxPlayers 
            });
        }
    }

    socket.on('leaveRoom', () => handleLeaveRoom(socket));
    socket.on('disconnect', () => handleLeaveRoom(socket));

    socket.on('backToLobby', ({ roomCode }) => {
        const room = rooms[roomCode];
        if (room) {
            const player = room.players.find(p => p.id === socket.id);
            if (player) player.state = 'lobby';
            io.to(roomCode).emit('roomUpdate', { roomCode: room.roomCode, roomID: room.roomID, players: room.players, maxPlayers: room.maxPlayers });
        }
    });

});

server.listen(3000, () => {
    console.log('\n==================================================');
    console.log('🐵 Monkey Word Speed Server is active! 🍌');
    console.log('👉 กดลิงก์นี้เพื่อเข้าสู่ระบบเกม: http://localhost:3000');
    console.log('==================================================\n');
});