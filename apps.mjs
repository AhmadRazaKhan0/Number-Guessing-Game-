import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getFirestore, collection, addDoc, query, onSnapshot, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";

const firebaseConfig = JSON.parse(window.__firebase_config);
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const appId = window.__app_id || 'guess-pro-final';

let user = null;
let gameState = {
    active: false,
    secretNumber: 0,
    attemptsLeft: 0,
    maxAttempts: 0,
    range: 0,
    mode: '',
    startTime: null,
    timerInterval: null,
    history: [],
    hintsUsed: 0
};

const initAuth = async () => {
    try {
        if (typeof window.__initial_auth_token !== 'undefined' && window.__initial_auth_token) {
            await signInWithCustomToken(auth, window.__initial_auth_token);
        } else {
            await signInAnonymously(auth);
        }
    } catch (error) { console.error(error); }
};

onAuthStateChanged(auth, (u) => {
    user = u;
    if (user) listenToLeaderboard();
});

initAuth();

window.startGame = (range, attempts, mode) => {
    gameState = {
        active: true,
        secretNumber: Math.floor(Math.random() * range) + 1,
        attemptsLeft: attempts,
        maxAttempts: attempts,
        range: range,
        mode: mode,
        startTime: Date.now(),
        timerInterval: setInterval(updateTimer, 1000),
        history: [],
        hintsUsed: 0
    };

    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('game-screen').classList.remove('hidden');
    document.getElementById('result-screen').classList.add('hidden');
    document.getElementById('sub-header').innerText = `Finding number between 1 - ${range}`;
    document.getElementById('guess-history').innerHTML = '';
    document.getElementById('history-badge').innerText = '0 Guesses';
    document.getElementById('hint-btn').disabled = false;
    document.getElementById('hint-btn').style.opacity = '1';

    updateAttempts();
    updateTimer();

    const input = document.getElementById('user-guess');
    input.value = '';
    input.focus();
};

window.handleGuess = () => {
    if (!gameState.active) return;
    const input = document.getElementById('user-guess');
    const feedback = document.getElementById('feedback');
    const guess = parseInt(input.value);

    if (isNaN(guess) || guess < 1 || guess > gameState.range) {
        feedback.innerHTML = `<span class="text-red-400">Enter 1 to ${gameState.range}</span>`;
        return;
    }

    gameState.attemptsLeft--;
    const diff = guess - gameState.secretNumber;
    const historyObj = { guess, result: diff === 0 ? 'correct' : (diff > 0 ? 'high' : 'low') };
    gameState.history.unshift(historyObj);

    addToHistoryUI(historyObj);
    updateAttempts();

    if (guess === gameState.secretNumber) {
        endGame(true);
    } else if (gameState.attemptsLeft <= 0) {
        endGame(false);
    } else {
        feedback.innerHTML = diff > 0 ? "📉 GO LOWER" : "📈 GO HIGHER";
        input.value = '';
        input.focus();
    }
};

window.getHint = () => {
    if (gameState.hintsUsed >= 2) return;
    gameState.hintsUsed++;
    const feedback = document.getElementById('feedback');
    const isEven = gameState.secretNumber % 2 === 0;

    feedback.innerHTML = `<span class="text-indigo-400">${gameState.hintsUsed === 1 ? 'Hint: Number is ' + (isEven ? 'EVEN' : 'ODD') : 'Hint: Nearest 10 is ' + Math.round(gameState.secretNumber / 10) * 10}</span>`;

    if (gameState.hintsUsed === 2) {
        document.getElementById('hint-btn').disabled = true;
        document.getElementById('hint-btn').style.opacity = '0.3';
    }
};

async function endGame(isWin) {
    gameState.active = false;
    clearInterval(gameState.timerInterval);
    const duration = Math.floor((Date.now() - gameState.startTime) / 1000);

    document.getElementById('game-screen').classList.add('hidden');
    document.getElementById('result-screen').classList.remove('hidden');

    const icon = document.getElementById('result-icon');
    const title = document.getElementById('result-title');
    const msg = document.getElementById('result-msg');

    if (isWin) {
        icon.innerText = "⭐";
        title.innerText = "GLORIOUS WIN";
        title.className = "text-4xl font-black text-emerald-400 tracking-tighter";
        msg.innerText = `You solved the ${gameState.mode} level in ${duration}s!`;

        if (user) {
            try {
                await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'leaderboard'), {
                    uid: user.uid,
                    tries: gameState.maxAttempts - gameState.attemptsLeft,
                    time: duration,
                    timestamp: serverTimestamp()
                });
            } catch (e) { console.error(e); }
        }
    } else {
        icon.innerText = "✖";
        title.innerText = "DEFEAT";
        title.className = "text-4xl font-black text-red-500 tracking-tighter";
        msg.innerText = `The target was ${gameState.secretNumber}. Try again!`;
    }
}

function updateTimer() {
    if (!gameState.startTime) return;
    const elapsed = Math.floor((Date.now() - gameState.startTime) / 1000);
    document.getElementById('timer-display').innerText = `${elapsed}s`;
}

function updateAttempts() {
    document.getElementById('attempts-count').innerText = gameState.attemptsLeft;
}

function addToHistoryUI(item) {
    const container = document.getElementById('guess-history');
    if (gameState.history.length === 1) container.innerHTML = '';

    const div = document.createElement('div');
    div.className = "history-item flex justify-between items-center bg-white/5 p-3 rounded-xl border border-white/5 mb-2";
    const color = item.result === 'correct' ? 'text-emerald-400' : (item.result === 'high' ? 'text-red-400' : 'text-blue-400');
    div.innerHTML = `<span class="text-sm">Guess <b class="text-white">${item.guess}</b></span> <span class="${color} text-[10px] font-black uppercase tracking-widest">${item.result}</span>`;
    container.prepend(div);
    document.getElementById('history-badge').innerText = `${gameState.history.length} Guesses`;
}

function listenToLeaderboard() {
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'leaderboard'));
    onSnapshot(q, (snapshot) => {
        const data = [];
        snapshot.forEach(doc => data.push(doc.data()));
        data.sort((a, b) => a.tries - b.tries || a.time - b.time);

        const container = document.getElementById('leaderboard');
        container.innerHTML = data.slice(0, 10).map((entry, i) => `
                    <div class="flex justify-between items-center text-xs bg-white/5 p-3 rounded-xl border border-white/5">
                        <span class="text-gray-500 font-black w-4">${i + 1}</span>
                        <span class="flex-1 truncate mx-3 text-gray-300 font-medium">PLAYER_${entry.uid.slice(-4)}</span>
                        <span class="text-emerald-400 font-black">${entry.tries} <span class="text-[9px] text-gray-500 font-normal">TRIES</span></span>
                    </div>
                `).join('') || '<div class="text-gray-600 text-xs italic text-center py-4">Waiting for first winner...</div>';
    }, (err) => console.error(err));
}

window.resetUI = () => {
    document.getElementById('result-screen').classList.add('hidden');
    document.getElementById('setup-screen').classList.remove('hidden');
    document.getElementById('sub-header').innerText = "Select a challenge level";
};

document.getElementById('user-guess').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleGuess();
});