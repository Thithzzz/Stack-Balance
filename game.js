(() => {
  'use strict';

  const canvas = document.querySelector('#game-canvas');
  const ctx = canvas.getContext('2d');
  const overlay = document.querySelector('#overlay');
  const title = document.querySelector('#dialog-title');
  const kicker = document.querySelector('#dialog-kicker');
  const copy = document.querySelector('#dialog-copy');
  const hint = document.querySelector('#dialog-hint');
  const dialogButton = document.querySelector('#dialog-button');
  const scoreOutput = document.querySelector('#score-value');
  const timeOutput = document.querySelector('#time-value');
  const levelOutput = document.querySelector('#level-value');
  const progressDots = document.querySelector('#progress-dots');
  const dropButton = document.querySelector('#drop-button');
  const restartButton = document.querySelector('#restart-button');
  const windIndicator = document.querySelector('#wind-indicator');
  const windLabel = document.querySelector('#wind-label');
  const announcement = document.querySelector('#game-announcement');
  const saveKey = 'stack-balance-save-v1';

  const levels = {
    1: {
      name: 'STARTER',
      blocks: [
        { width: 174, height: 39, color: '#f5c64d', lean: 8 },
        { width: 146, height: 43, color: '#e85f43', lean: -7 },
        { width: 156, height: 36, color: '#83bfa3', lean: 10 },
        { width: 124, height: 44, color: '#f29b55', lean: -9 },
        { width: 132, height: 38, color: '#6f9da0', lean: 7 },
        { width: 108, height: 41, color: '#e4a6a0', lean: -6 }
      ],
      wind: false
    },
    2: {
      name: 'CROSSWIND',
      blocks: [
        { width: 153, height: 39, color: '#f5c64d', lean: -10 },
        { width: 126, height: 42, color: '#e85f43', lean: 8 },
        { width: 139, height: 37, color: '#83bfa3', lean: -9 },
        { width: 111, height: 44, color: '#f29b55', lean: 11 },
        { width: 97, height: 40, color: '#6f9da0', lean: -7 }
      ],
      wind: true
    }
  };

  const state = {
    phase: 'title',
    level: 1,
    score: 0,
    startedAt: 0,
    elapsed: 0,
    blocks: [],
    active: null,
    animation: null,
    viewport: { width: 0, height: 0, dpr: 1 },
    platform: { x: 0, width: 0, top: 0, height: 16 },
    windAt: 0,
    windDirection: 1,
    lastFrame: 0,
    wobble: 0,
    fallOffset: 0,
    pointerDown: false,
    windUntil: 0
  };

  const blockColors = ['#f5c64d', '#e85f43', '#83bfa3', '#f29b55', '#6f9da0', '#e4a6a0'];

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.viewport = { width: rect.width, height: rect.height, dpr };
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    state.platform.width = Math.min(290, rect.width * 0.46);
    state.platform.x = rect.width / 2 - state.platform.width / 2;
    state.platform.top = rect.height - 70;
    if (state.active && !state.animation) {
      state.active.x = clamp(state.active.x, state.active.width / 2, rect.width - state.active.width / 2);
    }
    draw();
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function showDialog({ kickerText, titleHtml, body, detail, button, action }) {
    kicker.textContent = kickerText;
    title.innerHTML = titleHtml;
    copy.textContent = body;
    hint.textContent = detail;
    dialogButton.querySelector('span:first-child').textContent = button;
    dialogButton.onclick = action;
    overlay.hidden = false;
  }

  function hideDialog() {
    dialogButton.blur();
    overlay.hidden = true;
  }

  function readSavedProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(saveKey));
      if (saved?.version !== 1 || saved.level !== 2 || !Number.isFinite(saved.score) || !Array.isArray(saved.blocks)) return null;
      return {
        score: Math.max(0, Math.floor(saved.score)),
        elapsed: Number.isFinite(saved.elapsed) ? Math.max(0, saved.elapsed) : 0,
        blocks: saved.blocks
          .filter((block) => Number.isFinite(block.xRatio) && block.xRatio >= 0 && block.xRatio <= 1)
          .slice(0, levels[2].blocks.length)
      };
    } catch {
      return null;
    }
  }

  function saveProgress(blocks = state.blocks) {
    if (!state.startedAt) return;
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    try {
      localStorage.setItem(saveKey, JSON.stringify({
        version: 1,
        level: 2,
        score: state.score,
        elapsed: state.elapsed,
        blocks: blocks.map((block) => ({ xRatio: block.x / state.viewport.width }))
      }));
    } catch {
      // Keep the game playable when browser storage is unavailable.
    }
  }

  function clearSavedProgress() {
    try {
      localStorage.removeItem(saveKey);
    } catch {
      // Storage may be disabled by the browser.
    }
  }

  function continueSavedGame() {
    const saved = readSavedProgress();
    if (!saved) {
      showTitle();
      return;
    }

    state.score = saved.score;
    state.elapsed = saved.elapsed;
    state.startedAt = performance.now() - saved.elapsed * 1000;
    let heightAbovePlatform = 0;
    state.blocks = saved.blocks.map((placement, index) => {
      const spec = levels[2].blocks[index];
      const width = Math.min(spec.width, state.viewport.width - 24);
      heightAbovePlatform += spec.height;
      return {
        x: clamp(placement.xRatio * state.viewport.width, width / 2, state.viewport.width - width / 2),
        y: state.platform.top - heightAbovePlatform,
        width,
        height: spec.height,
        lean: spec.lean,
        color: spec.color
      };
    });

    if (state.blocks.length === levels[2].blocks.length) {
      state.level = 2;
      updateHud();
      showFinalWin();
      return;
    }
    startLevel(2, true);
  }

  function resetGame() {
    clearSavedProgress();
    state.level = 1;
    state.score = 0;
    state.elapsed = 0;
    state.blocks = [];
    state.active = null;
    state.animation = null;
    state.phase = 'title';
    state.wobble = 0;
    state.fallOffset = 0;
    state.windAt = 0;
    state.windUntil = 0;
    state.startedAt = 0;
    windIndicator.hidden = true;
    updateHud();
    showTitle();
    draw();
  }

  function showTitle() {
    const saved = readSavedProgress();
    if (saved) {
      showDialog({
        kickerText: 'SAVED PROGRESS',
        titleHtml: 'Pick up<br><em>where you left off.</em>',
        body: 'Level 1 is complete. Your Level 2 progress is saved in this browser.',
        detail: `Saved score: ${saved.score.toLocaleString()}. Continue from your last stable block.`,
        button: 'Continue level 2',
        action: continueSavedGame
      });
      return;
    }
    showDialog({
      kickerText: 'A LITTLE GAME OF GRAVITY',
      titleHtml: 'Stack<br><em>Balance</em>',
      body: 'Build a tower that can stand on its own. Line up each block, then let it drop.',
      detail: 'Move with ← → or A / D. Press Space, click, or tap DROP to place.',
      button: 'Start stacking',
      action: startLevelOne
    });
  }

  function startLevelOne() {
    state.startedAt = performance.now();
    startLevel(1);
  }

  function startLevel(level, preserveBlocks = false) {
    state.level = level;
    if (!preserveBlocks) state.blocks = [];
    state.active = null;
    state.animation = null;
    state.wobble = 0;
    state.fallOffset = 0;
    state.phase = 'playing';
    const levelInfo = levels[level];
    state.windAt = levelInfo.wind ? performance.now() + 5000 : 0;
    state.windUntil = 0;
    state.windDirection = 1;
    windIndicator.hidden = !levelInfo.wind;
    createActiveBlock();
    updateHud();
    hideDialog();
    announce(`Level ${level}: ${levelInfo.name}. ${levelInfo.blocks.length} blocks.`);
    draw();
  }

  function createActiveBlock() {
    const sequence = levels[state.level].blocks;
    const spec = sequence[state.blocks.length];
    if (!spec) return;
    const width = Math.min(spec.width, state.viewport.width - 24);
    state.active = {
      x: state.viewport.width / 2,
      y: Math.max(38, state.platform.top - 188 - state.blocks.reduce((sum, block) => sum + block.height, 0)),
      width,
      height: spec.height,
      lean: spec.lean,
      color: spec.color,
      phase: Math.random() * Math.PI * 2
    };
    state.phase = 'playing';
  }

  function startDrop() {
    if (state.phase !== 'playing' || !state.active || state.animation) return;
    const block = { ...state.active, targetY: getLandingY(state.active.height) };
    state.active = null;
    state.animation = { type: 'drop', block, started: performance.now(), duration: 390 };
    state.phase = 'dropping';
    announce('Block dropping.');
  }

  function getLandingY(height) {
    if (!state.blocks.length) return state.platform.top - height;
    const top = state.blocks[state.blocks.length - 1];
    return top.y - height;
  }

  function settleDrop(block) {
    const lower = state.blocks[state.blocks.length - 1];
    const supportLeft = lower ? lower.x - lower.width / 2 : state.platform.x;
    const supportRight = lower ? lower.x + lower.width / 2 : state.platform.x + state.platform.width;
    const left = block.x - block.width / 2;
    const right = block.x + block.width / 2;
    const overlap = Math.min(right, supportRight) - Math.max(left, supportLeft);
    const minimumOverlap = Math.min(block.width, supportRight - supportLeft) * 0.2;

    state.blocks.push(block);
    const stable = overlap >= minimumOverlap && isTowerBalanced();
    if (!stable) {
      state.animation = { type: 'wobble', started: performance.now(), duration: 850, block };
      state.phase = 'wobbling';
      state.wobble = 1;
      announce('The tower is off balance.');
      return;
    }

    const supportCenter = (supportLeft + supportRight) / 2;
    const centered = Math.abs(block.x - supportCenter) <= (supportRight - supportLeft) * 0.16;
    state.score += 100 + (centered ? 25 : 0);
    updateHud();
    announce(centered ? 'Block placed. Center bonus.' : 'Block placed.');
    if (state.level === 2) saveProgress();

    if (state.blocks.length === levels[state.level].blocks.length) {
      if (state.level === 1) showLevelOneWin();
      else showFinalWin();
      return;
    }
    createActiveBlock();
  }

  // Check every interface from top to bottom using the weighted center of all blocks above it.
  function isTowerBalanced() {
    for (let supportIndex = 0; supportIndex < state.blocks.length; supportIndex += 1) {
      const support = state.blocks[supportIndex];
      let totalMass = 0;
      let weightedCenter = 0;
      for (let aboveIndex = supportIndex + 1; aboveIndex < state.blocks.length; aboveIndex += 1) {
        const above = state.blocks[aboveIndex];
        const mass = above.width * above.height;
        totalMass += mass;
        weightedCenter += above.x * mass;
      }
      if (totalMass === 0) continue;
      const centerOfMass = weightedCenter / totalMass;
      const margin = Math.min(5, support.width * 0.04);
      if (centerOfMass < support.x - support.width / 2 + margin || centerOfMass > support.x + support.width / 2 - margin) {
        return false;
      }
    }
    const totalMass = state.blocks.reduce((sum, block) => sum + block.width * block.height, 0);
    const centerOfMass = state.blocks.reduce((sum, block) => sum + block.x * block.width * block.height, 0) / totalMass;
    return centerOfMass >= state.platform.x + 5 && centerOfMass <= state.platform.x + state.platform.width - 5;
  }

  function showLevelOneWin() {
    state.phase = 'levelComplete';
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    saveProgress([]);
    showDialog({
      kickerText: 'LEVEL 01 / COMPLETE',
      titleHtml: 'Nicely<br><em>balanced.</em>',
      body: 'Six blocks, still standing. Level 2 adds a crosswind and gives you five blocks to build with.',
      detail: 'The wind warning appears before each gust. Counter-steer with the arrow keys.',
      button: 'Face the wind',
      action: () => showLevelTwoIntro()
    });
    announce('Level 1 complete. Continue to the crosswind level.');
  }

  function showLevelTwoIntro() {
    state.level = 2;
    saveProgress([]);
    updateHud();
    showDialog({
      kickerText: 'LEVEL 02 / CROSSWIND',
      titleHtml: 'Mind the<br><em>gust.</em>',
      body: 'You have five blocks. The first gust arrives after 5 seconds; after that, wind pushes for 2 seconds every 10 seconds.',
      detail: 'Watch the wind marker and steer against the arrow before each gust.',
      button: 'Start level 2',
      action: () => startLevel(2)
    });
  }

  function showFinalWin() {
    clearSavedProgress();
    state.phase = 'won';
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    updateHud();
    showDialog({
      kickerText: 'TOWER COMPLETE',
      titleHtml: 'Built to<br><em>last.</em>',
      body: `Both levels complete. Final score: ${state.score.toLocaleString()}.`,
      detail: `Time: ${formatTime(state.elapsed)}. Every block found its balance.`,
      button: 'Play again',
      action: resetGame
    });
    announce(`You win. Final score ${state.score}.`);
  }

  function showGameOver(reason) {
    state.phase = 'lost';
    state.animation = null;
    state.active = null;
    state.elapsed = (performance.now() - state.startedAt) / 1000;
    windIndicator.hidden = true;
    updateHud();
    showDialog({
      kickerText: 'TOWER DOWN',
      titleHtml: 'A little<br><em>too far.</em>',
      body: `${reason} Final score: ${state.score.toLocaleString()}.`,
      detail: `You stacked ${state.blocks.length} block${state.blocks.length === 1 ? '' : 's'} in ${formatTime(state.elapsed)}.`,
      button: 'Try again',
      action: state.level === 2 ? continueSavedGame : resetGame
    });
    announce(`Game over. ${reason} Final score ${state.score}.`);
  }

  function updateHud() {
    scoreOutput.textContent = String(state.score).padStart(4, '0');
    const levelInfo = levels[state.level];
    levelOutput.innerHTML = `${String(state.level).padStart(2, '0')} <span>${levelInfo.name}</span>`;
    const total = levelInfo.blocks.length;
    progressDots.replaceChildren(...Array.from({ length: total }, (_, index) => {
      const dot = document.createElement('span');
      dot.className = `progress-dot${index < state.blocks.length ? ' filled' : ''}`;
      return dot;
    }));
  }

  function formatTime(seconds) {
    const whole = Math.floor(seconds);
    return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
  }

  function announce(message) {
    announcement.textContent = message;
  }

  function updateWind(now, delta) {
    if (state.level !== 2 || state.phase !== 'playing' || !state.active) return;
    if (now >= state.windAt) {
      state.windDirection *= -1;
      state.windAt = now + 10000;
      state.windUntil = now + 2000;
    }
    const gustActive = state.windUntil && now < state.windUntil;
    if (gustActive) {
      state.active.x += state.windDirection * 44 * delta;
      state.active.x = clamp(state.active.x, state.active.width / 2, state.viewport.width - state.active.width / 2);
      windLabel.textContent = state.windDirection < 0 ? 'GUST PUSHING LEFT' : 'GUST PUSHING RIGHT';
      document.querySelector('.wind-arrow').textContent = state.windDirection < 0 ? '←' : '→';
    } else {
      windLabel.textContent = `WIND IN ${Math.max(1, Math.ceil((state.windAt - now) / 1000))}`;
      document.querySelector('.wind-arrow').textContent = '←';
    }
  }

  function update(now, delta) {
    if (state.phase === 'playing') {
      state.elapsed = (now - state.startedAt) / 1000;
      updateWind(now, delta);
    }
    if (state.animation) {
      const animation = state.animation;
      const progress = clamp((now - animation.started) / animation.duration, 0, 1);
      if (animation.type === 'drop') {
        animation.block.y = lerp(animation.fromY ?? animation.block.y - 190, animation.block.targetY, easeIn(progress));
        if (progress === 1) {
          const landed = animation.block;
          state.animation = null;
          settleDrop(landed);
        }
      } else if (animation.type === 'wobble') {
        state.wobble = Math.sin(progress * Math.PI * 9) * (1 - progress) * 0.055;
        if (progress === 1) {
          state.animation = { type: 'fall', started: now, duration: 670 };
          state.phase = 'falling';
        }
      } else if (animation.type === 'fall') {
        state.fallOffset = easeIn(progress) * state.viewport.height * 0.7;
        if (progress === 1) showGameOver('The center of mass left its support.');
      }
    }
    if (state.phase === 'playing' && Math.floor(state.elapsed) !== Math.floor(state.lastTime ?? -1)) {
      timeOutput.textContent = formatTime(state.elapsed);
      state.lastTime = state.elapsed;
    }
  }

  function lerp(from, to, amount) { return from + (to - from) * amount; }
  function easeIn(amount) { return amount * amount; }

  function draw() {
    const { width, height } = state.viewport;
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);
    drawBackdrop(width, height);

    ctx.save();
    if (state.wobble) {
      ctx.translate(width / 2, state.platform.top);
      ctx.rotate(state.wobble);
      ctx.translate(-width / 2, -state.platform.top);
    }
    if (state.fallOffset) ctx.translate(0, state.fallOffset);
    state.blocks.forEach((block, index) => drawBlock(block, index));
    if (state.active && state.phase === 'playing') {
      drawAimLine(state.active);
      drawBlock(state.active, state.blocks.length);
    }
    if (state.animation?.type === 'drop') drawBlock(state.animation.block, state.blocks.length);
    drawPlatform();
    ctx.restore();
  }

  function drawBackdrop(width, height) {
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#dff1e3');
    sky.addColorStop(1, '#c5e3d3');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(24, 59, 53, .07)';
    ctx.lineWidth = 1;
    const spacing = 36;
    for (let x = spacing; x < width; x += spacing) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    }
    for (let y = spacing; y < height; y += spacing) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    }
    const horizon = state.platform.top + state.platform.height;
    ctx.fillStyle = '#b7dac5';
    ctx.fillRect(0, horizon + 16, width, height - horizon - 16);
    ctx.fillStyle = 'rgba(24, 59, 53, .07)';
    ctx.fillRect(0, horizon + 16, width, 1);
    ctx.fillStyle = 'rgba(24, 59, 53, .12)';
    ctx.font = '10px "DM Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('KEEP THE CENTER OVER THE SUPPORT', 14, height - 22);
  }

  function drawPlatform() {
    const { x, width, top, height } = state.platform;
    ctx.fillStyle = '#183b35';
    ctx.fillRect(x - 9, top + height, width + 18, 8);
    ctx.fillStyle = '#f5c64d';
    ctx.fillRect(x, top, width, height);
    ctx.strokeStyle = '#183b35';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, top, width, height);
    ctx.fillStyle = 'rgba(24, 59, 53, .18)';
    for (let dot = x + 12; dot < x + width - 6; dot += 22) {
      ctx.fillRect(dot, top + 6, 3, 3);
    }
  }

  function drawAimLine(block) {
    const landingY = getLandingY(block.height);
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = 'rgba(24, 59, 53, .42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(block.x, block.y + block.height + 7);
    ctx.lineTo(block.x, landingY - 5);
    ctx.stroke();
    ctx.restore();
  }

  function drawBlock(block, index) {
    const { x, y, width, height, lean, color } = block;
    const slant = lean || 0;
    const left = x - width / 2;
    const topLeft = left + slant;
    const topRight = left + width - slant * 0.4;
    const shade = blockColors[index % blockColors.length];
    ctx.save();
    ctx.fillStyle = 'rgba(24, 59, 53, .15)';
    ctx.beginPath();
    ctx.moveTo(left + 3, y + height + 5);
    ctx.lineTo(left + width + 4, y + height + 5);
    ctx.lineTo(topRight + 4, y + 3);
    ctx.lineTo(topLeft + 4, y + 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = color || shade;
    ctx.strokeStyle = '#183b35';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(left, y + height);
    ctx.lineTo(left + width, y + height);
    ctx.lineTo(topRight, y);
    ctx.lineTo(topLeft, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.42)';
    ctx.fillRect(topLeft + 10, y + 7, Math.max(12, width * .19), 3);
    ctx.restore();
  }

  function moveActive(amount) {
    if (!state.active || state.phase !== 'playing') return;
    state.active.x = clamp(state.active.x + amount, state.active.width / 2, state.viewport.width - state.active.width / 2);
    draw();
  }

  function pointToCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (state.phase !== 'playing' || !state.active) return;
    state.pointerDown = true;
    canvas.setPointerCapture(event.pointerId);
    const point = pointToCanvas(event);
    if (point.y < state.active.y + state.active.height + 30) {
      state.active.x = clamp(point.x, state.active.width / 2, state.viewport.width - state.active.width / 2);
      draw();
    } else {
      state.active.x = clamp(point.x, state.active.width / 2, state.viewport.width - state.active.width / 2);
      startDrop();
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    if (!state.pointerDown || !state.active) return;
    const point = pointToCanvas(event);
    state.active.x = clamp(point.x, state.active.width / 2, state.viewport.width - state.active.width / 2);
    draw();
  });
  canvas.addEventListener('pointerup', () => { state.pointerDown = false; });
  canvas.addEventListener('pointercancel', () => { state.pointerDown = false; });

  dropButton.addEventListener('click', startDrop);
  restartButton.addEventListener('click', resetGame);

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space') {
      event.preventDefault();
      if (state.phase === 'playing') startDrop();
      else if (state.phase === 'title') startLevelOne();
      return;
    }
    if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') {
      event.preventDefault();
      moveActive(-18);
    } else if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') {
      event.preventDefault();
      moveActive(18);
    }
  });

  let previousFrame = 0;
  function frame(now) {
    const delta = previousFrame ? Math.min((now - previousFrame) / 1000, 0.04) : 0;
    previousFrame = now;
    update(now, delta);
    draw();
    requestAnimationFrame(frame);
  }

  new ResizeObserver(resizeCanvas).observe(canvas);
  resizeCanvas();
  updateHud();
  showTitle();
  requestAnimationFrame(frame);
})();