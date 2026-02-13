(function () {
  'use strict';

  const COLS = 10;
  const ROWS = 20;
  const BLOCK_SIZE = 30;
  const COLORS = {
    I: '#0ea5e9',
    O: '#f59e0b',
    T: '#8b5cf6',
    S: '#10b981',
    Z: '#ef4444',
    J: '#2563eb',
    L: '#f97316',
    empty: '#dbeafe',
    ghost: 'rgba(37, 99, 235, 0.2)',
  };

  const SHAPES = {
    I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
    O: [[1, 1], [1, 1]],
    T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
    S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
    Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
    J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
    L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
  };

  const SCORE_TABLE = { 1: 100, 2: 300, 3: 500, 4: 800 };
  const LINES_PER_LEVEL = 10;
  const INITIAL_DROP_INTERVAL = 1000;
  const MIN_DROP_INTERVAL = 100;

  const canvas = document.getElementById('gameCanvas');
  const nextCanvas = document.getElementById('nextCanvas');
  const ctx = canvas.getContext('2d');
  const nextCtx = nextCanvas.getContext('2d');

  const scoreEl = document.getElementById('score');
  const highScoreEl = document.getElementById('highScore');
  const levelEl = document.getElementById('level');
  const linesEl = document.getElementById('lines');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlaySubtitle = document.getElementById('overlaySubtitle');
  const gameOverOverlay = document.getElementById('gameOverOverlay');
  const finalScoreEl = document.getElementById('finalScore');
  const restartBtn = document.getElementById('restartBtn');
  const startBtn = document.getElementById('startBtn');

  let board = [];
  let currentPiece = null;
  let nextPiece = null;
  let score = 0;
  let level = 1;
  let lines = 0;
  let gameOver = false;
  let paused = false;
  let dropInterval = INITIAL_DROP_INTERVAL;
  let lastDrop = 0;
  let animationId = null;

  function getHighScore() {
    return parseInt(localStorage.getItem('tetrisHighScore') || '0', 10);
  }

  function setHighScore(value) {
    localStorage.setItem('tetrisHighScore', String(value));
    highScoreEl.textContent = value;
  }

  function createPiece(type) {
    const shape = SHAPES[type].map(row => [...row]);
    return {
      type,
      shape,
      x: Math.floor((COLS - shape[0].length) / 2),
      y: 0,
      color: COLORS[type],
    };
  }

  function randomPiece() {
    const types = 'IOTZSJL';
    return createPiece(types[Math.floor(Math.random() * types.length)]);
  }

  function rotateMatrix(matrix) {
    const rows = matrix.length;
    const cols = matrix[0].length;
    const rotated = [];
    for (let c = 0; c < cols; c++) {
      rotated[c] = [];
      for (let r = rows - 1; r >= 0; r--) rotated[c].push(matrix[r][c]);
    }
    return rotated;
  }

  function initBoard() {
    board = Array(ROWS)
      .fill(null)
      .map(() => Array(COLS).fill(null));
  }

  function collides(piece, offsetX = 0, offsetY = 0) {
    const { shape, x, y } = piece;
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (!shape[r][c]) continue;
        const ny = y + r + offsetY;
        const nx = x + c + offsetX;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && board[ny][nx]) return true;
      }
    }
    return false;
  }

  function mergePiece() {
    if (!currentPiece) return;
    const { shape, x, y, color } = currentPiece;
    for (let r = 0; r < shape.length; r++) {
      for (let c = 0; c < shape[r].length; c++) {
        if (shape[r][c]) {
          const ny = y + r;
          const nx = x + c;
          if (ny >= 0) board[ny][nx] = color;
        }
      }
    }
  }

  function clearLines() {
    let cleared = 0;
    let row = ROWS - 1;
    while (row >= 0) {
      if (board[row].every(cell => cell !== null)) {
        board.splice(row, 1);
        board.unshift(Array(COLS).fill(null));
        cleared++;
      } else {
        row--;
      }
    }
    if (cleared > 0) {
      score += (SCORE_TABLE[cleared] || 0) * level;
      lines += cleared;
      level = Math.floor(lines / LINES_PER_LEVEL) + 1;
      dropInterval = Math.max(MIN_DROP_INTERVAL, INITIAL_DROP_INTERVAL - (level - 1) * 80);
    }
  }

  function spawnPiece() {
    currentPiece = nextPiece || randomPiece();
    nextPiece = randomPiece();
    drawNext();
    if (collides(currentPiece)) {
      gameOver = true;
      showGameOver();
      return;
    }
  }

  function hardDrop() {
    if (!currentPiece || gameOver || paused) return;
    while (!collides(currentPiece, 0, 1)) {
      currentPiece.y++;
      score += 2;
    }
    mergePiece();
    clearLines();
    spawnPiece();
    updateUI();
  }

  function moveDown() {
    if (!currentPiece || gameOver || paused) return;
    if (collides(currentPiece, 0, 1)) {
      mergePiece();
      clearLines();
      spawnPiece();
      updateUI();
      return;
    }
    currentPiece.y++;
    score += 1;
    lastDrop = performance.now();
    updateUI();
  }

  function moveLeft() {
    if (!currentPiece || gameOver || paused) return;
    if (!collides(currentPiece, -1, 0)) currentPiece.x--;
  }

  function moveRight() {
    if (!currentPiece || gameOver || paused) return;
    if (!collides(currentPiece, 1, 0)) currentPiece.x++;
  }

  function rotate() {
    if (!currentPiece || gameOver || paused) return;
    const rotated = rotateMatrix(currentPiece.shape);
    const prev = currentPiece.shape;
    currentPiece.shape = rotated;
    if (collides(currentPiece)) currentPiece.shape = prev;
  }

  function getGhostY() {
    if (!currentPiece) return 0;
    let y = 0;
    while (!collides(currentPiece, 0, y + 1)) y++;
    return currentPiece.y + y;
  }

  function drawBlock(ctx, x, y, color, size = BLOCK_SIZE, isGhost = false) {
    const px = x * size;
    const py = y * size;
    if (isGhost) {
      ctx.fillStyle = COLORS.ghost;
      ctx.fillRect(px + 1, py + 1, size - 2, size - 2);
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1, py + 1, size - 2, size - 2);
      return;
    }
    ctx.fillStyle = color;
    ctx.fillRect(px + 1, py + 1, size - 2, size - 2);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(px + 2, py + 2, size - 5, (size - 5) / 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 1;
    ctx.strokeRect(px, py, size, size);
  }

  function drawBoard() {
    ctx.fillStyle = COLORS.empty;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board[r][c]) drawBlock(ctx, c, r, board[r][c]);
      }
    }

    if (currentPiece && !gameOver) {
      const ghostY = getGhostY();
      const { shape, x, color } = currentPiece;
      for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
          if (shape[r][c]) drawBlock(ctx, x + c, ghostY + r, color, BLOCK_SIZE, true);
        }
      }
      for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
          if (shape[r][c]) drawBlock(ctx, currentPiece.x + c, currentPiece.y + r, color);
        }
      }
    }
  }

  function drawNext() {
    const cell = 24;
    const pad = (120 - nextPiece.shape[0].length * cell) / 2;
    nextCtx.fillStyle = '#dbeafe';
    nextCtx.fillRect(0, 0, 120, 120);
    for (let r = 0; r < nextPiece.shape.length; r++) {
      for (let c = 0; c < nextPiece.shape[r].length; c++) {
        if (nextPiece.shape[r][c]) {
          nextCtx.fillStyle = nextPiece.color;
          nextCtx.fillRect(pad + c * cell + 1, pad + r * cell + 1, cell - 2, cell - 2);
        }
      }
    }
  }

  function updateUI() {
    scoreEl.textContent = score;
    levelEl.textContent = level;
    linesEl.textContent = lines;
    if (score > getHighScore()) setHighScore(score);
  }

  function showGameOver() {
    finalScoreEl.textContent = 'Pontuação: ' + score;
    gameOverOverlay.classList.remove('hidden');
    cancelAnimationFrame(animationId);
  }

  function hideOverlays() {
    overlay.classList.add('hidden');
    gameOverOverlay.classList.add('hidden');
  }

  function gameLoop(now = 0) {
    if (gameOver) return;
    if (!paused && currentPiece && now - lastDrop > dropInterval) {
      moveDown();
      lastDrop = now;
    }
    drawBoard();
    animationId = requestAnimationFrame(gameLoop);
  }

  function startGame() {
    initBoard();
    score = 0;
    level = 1;
    lines = 0;
    gameOver = false;
    paused = false;
    dropInterval = INITIAL_DROP_INTERVAL;
    lastDrop = performance.now();
    nextPiece = null;
    currentPiece = null;
    hideOverlays();
    startBtn.textContent = 'REINICIAR';
    spawnPiece();
    updateUI();
    highScoreEl.textContent = getHighScore();
    if (animationId) cancelAnimationFrame(animationId);
    gameLoop();
  }

  function togglePause() {
    if (gameOver) return;
    paused = !paused;
    if (paused) {
      overlayTitle.textContent = 'PAUSA';
      overlaySubtitle.textContent = 'Pressione P ou ESPAÇO para continuar';
      overlay.classList.remove('hidden');
    } else {
      overlay.classList.add('hidden');
    }
  }

  function handleKey(e) {
    if (e.code === 'Space') {
      e.preventDefault();
      if (gameOver) return;
      if (paused) {
        paused = false;
        overlay.classList.add('hidden');
        return;
      }
      hardDrop();
      return;
    }
    if (paused || gameOver) return;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        e.preventDefault();
        moveLeft();
        break;
      case 'ArrowRight':
      case 'KeyD':
        e.preventDefault();
        moveRight();
        break;
      case 'ArrowDown':
      case 'KeyS':
        e.preventDefault();
        moveDown();
        break;
      case 'ArrowUp':
      case 'KeyW':
        e.preventDefault();
        rotate();
        break;
      case 'KeyP':
        e.preventDefault();
        togglePause();
        break;
    }
  }

  startBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', startGame);
  document.addEventListener('keydown', handleKey);

  highScoreEl.textContent = getHighScore();
  overlayTitle.textContent = 'TETRIS';
  overlaySubtitle.textContent = 'Clique em INICIAR JOGO para começar';
  overlay.classList.remove('hidden');
})();
