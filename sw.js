<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>NE10O8 | OFFLINE</title>
  <style>
    :root {
      --bg: #F9F9EE;
      --ink: #1C1917;
      --accent: #B22222;
      --gold: #F5D21F;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
    body {
      background: var(--bg);
      color: var(--ink);
      font-family: -apple-system, BlinkMacSystemFont, 'Pretendard', sans-serif;
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px;
      gap: 16px;
      user-select: none;
    }
    .header {
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .badge {
      display: inline-block;
      margin: 0 auto;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: .08em;
      background: var(--gold);
      border: 1.5px solid var(--ink);
      border-radius: 999px;
      padding: 3px 10px;
    }
    h1 { font-size: 22px; font-weight: 800; }
    p { font-size: 13.5px; opacity: .75; }

    .game-wrap {
      width: 100%;
      max-width: 680px;
      background: #FFFDF8;
      border: 2px solid var(--ink);
      border-radius: 14px;
      padding: 12px;
      box-shadow: 0 6px 0 rgba(0, 0, 0, 0.12);
    }
    canvas {
      display: block;
      width: 100%;
      height: auto;
      background: #F3F3EE;
      border: 1.5px solid var(--ink);
      border-radius: 8px;
      touch-action: manipulation;
      cursor: pointer;
    }
    .hud {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 10px;
      font-size: 13px;
      font-weight: 800;
    }
    .btn {
      background: var(--ink);
      color: #FFF;
      border: none;
      border-radius: 8px;
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .btn:active { transform: scale(.97); }
  </style>
</head>
<body>
  <div class="header">
    <span class="badge">OFFLINE MODE</span>
    <h1>인터넷 연결이 끊겼어요</h1>
    <p>Wi-Fi가 돌아올 때까지 마스코트와 점프 게임 한 판 어때요? (스페이스 / 터치)</p>
  </div>

  <div class="game-wrap">
    <canvas id="gameCanvas" width="640" height="220"></canvas>
    <div class="hud">
      <div>SCORE: <span id="scoreEl">0</span> &nbsp;|&nbsp; BEST: <span id="bestEl">0</span></div>
      <button id="retryBtn" class="btn" type="button">다시 연결 시도</button>
    </div>
  </div>

  <script>
    const canvas = document.getElementById("gameCanvas");
    const ctx = canvas.getContext("2d");
    const scoreEl = document.getElementById("scoreEl");
    const bestEl = document.getElementById("bestEl");
    const retryBtn = document.getElementById("retryBtn");

    const catImg = new Image();
    catImg.src = "./mascot.png";

    const GROUND_Y = 188;
    let best = 0;
    try { best = Number(localStorage.getItem("ne10o8_offline_best") || 0); } catch (_) {}
    bestEl.textContent = best;

    let running = false;
    let gameOver = false;
    let score = 0;
    let speed = 5.2;
    let tick = 0;
    let obstacles = [];
    let dust = [];
    let groundOffset = 0;
    let spawnTimer = 0;
    let animId = null;

    const cat = {
      x: 56,
      y: GROUND_Y - 58,
      w: 58,
      h: 58,
      vy: 0,
      gravity: 0.65,
      jumpPower: -12.8,
      onGround: true,
      scaleX: 1,
      scaleY: 1,
      rotation: 0
    };

    function resetGame() {
      running = true;
      gameOver = false;
      score = 0;
      speed = 5.2;
      tick = 0;
      obstacles = [];
      dust = [];
      spawnTimer = 60;
      cat.y = GROUND_Y - cat.h;
      cat.vy = 0;
      cat.onGround = true;
      cat.scaleX = 1;
      cat.scaleY = 1;
      cat.rotation = 0;
      scoreEl.textContent = "0";
      if (!animId) loop();
    }

    function jump() {
      if (!running || gameOver) {
        resetGame();
        return;
      }
      if (cat.onGround) {
        cat.vy = cat.jumpPower;
        cat.onGround = false;
        // 점프 순간 세로로 쭉 늘리기
        cat.scaleX = 0.86;
        cat.scaleY = 1.18;
        spawnDust(cat.x + cat.w / 2, GROUND_Y, 5);
      }
    }

    function spawnDust(x, y, count = 1) {
      for (let i = 0; i < count; i++) {
        dust.push({
          x: x + (Math.random() - 0.5) * 14,
          y: y - 2 - Math.random() * 4,
          vx: -speed * (0.3 + Math.random() * 0.4),
          vy: -0.5 - Math.random() * 1.4,
          r: 2.5 + Math.random() * 3,
          life: 1
        });
      }
    }

    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" || e.code === "ArrowUp") {
        e.preventDefault();
        jump();
      }
    });
    canvas.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      jump();
    });

    retryBtn.addEventListener("click", () => location.reload());
    window.addEventListener("online", () => location.reload());

    function drawShadow() {
      const height = Math.max(0, (GROUND_Y - cat.h) - cat.y);
      const ratio = Math.max(0.35, 1 - height / 160);
      ctx.save();
      ctx.fillStyle = `rgba(28, 25, 23, ${0.18 * ratio})`;
      ctx.beginPath();
      ctx.ellipse(cat.x + cat.w / 2, GROUND_Y + 2, 22 * ratio, 5 * ratio, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawCat() {
      // 대기/달리기 시 통통 튀는 오프셋
      const bob = running && cat.onGround
        ? -Math.abs(Math.sin(tick * 0.24)) * 7
        : (!running && !gameOver ? Math.sin(tick * 0.06) * 2.5 : 0);

      const cx = cat.x + cat.w / 2;
      const bottomY = cat.y + cat.h + bob;

      ctx.save();
      ctx.translate(cx, bottomY);
      ctx.rotate(cat.rotation);
      ctx.scale(cat.scaleX, cat.scaleY);

      if (catImg.complete && catImg.naturalWidth > 0) {
        ctx.drawImage(catImg, -cat.w / 2, -cat.h, cat.w, cat.h);
      } else {
        // 이미지 로드 전 대체 실루엣
        ctx.fillStyle = "#1C1917";
        ctx.beginPath();
        ctx.roundRect(-20, -44, 40, 44, 10);
        ctx.fill();
      }
      ctx.restore();
    }

    function drawGround() {
      ctx.strokeStyle = "#1C1917";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      ctx.lineTo(canvas.width, GROUND_Y);
      ctx.stroke();

      // 움직이는 바닥 점선 (달리는 속도감)
      ctx.fillStyle = "rgba(28, 25, 23, 0.25)";
      for (let x = -groundOffset; x < canvas.width; x += 36) {
        ctx.fillRect(x, GROUND_Y + 6, 12, 2);
        ctx.fillRect(x + 18, GROUND_Y + 12, 5, 2);
      }
    }

    function drawDust() {
      dust.forEach((p) => {
        ctx.fillStyle = `rgba(28, 25, 23, ${0.22 * p.life})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    function drawObstacles() {
      obstacles.forEach((ob) => {
        ctx.fillStyle = "#B22222";
        ctx.strokeStyle = "#1C1917";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(ob.x, ob.y, ob.w, ob.h, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#F5D21F";
        ctx.beginPath();
        ctx.arc(ob.x + ob.w / 2, ob.y + ob.h / 2, 4, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    function update() {
      tick++;

      // 대기 상태에서도 숨쉬기 애니메이션용으로 살짝만
      if (!running) return;

      groundOffset = (groundOffset + speed) % 36;

      // 중력 및 착지
      const wasInAir = !cat.onGround;
      cat.vy += cat.gravity;
      cat.y += cat.vy;
      if (cat.y >= GROUND_Y - cat.h) {
        cat.y = GROUND_Y - cat.h;
        cat.vy = 0;
        cat.onGround = true;
        if (wasInAir) {
          // 착지 순간 살짝 눌림
          cat.scaleX = 1.18;
          cat.scaleY = 0.84;
          spawnDust(cat.x + cat.w / 2, GROUND_Y, 4);
        }
      }

      // 스케일 부드럽게 복원
      cat.scaleX += (1 - cat.scaleX) * 0.2;
      cat.scaleY += (1 - cat.scaleY) * 0.2;

      // 회전 (달릴 땐 살짝 좌우 흔들, 점프 땐 기울기)
      if (cat.onGround) {
        cat.rotation = Math.sin(tick * 0.24) * 0.06;
        if (tick % 10 === 0) spawnDust(cat.x + 12, GROUND_Y, 1);
      } else {
        cat.rotation = Math.max(-0.22, Math.min(0.22, cat.vy * 0.02));
      }

      // 먼지 업데이트
      for (let i = dust.length - 1; i >= 0; i--) {
        const p = dust[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 0.04;
        if (p.life <= 0) dust.splice(i, 1);
      }

      // 장애물 생성
      spawnTimer--;
      if (spawnTimer <= 0) {
        const h = 24 + Math.random() * 20;
        const w = 18 + Math.random() * 14;
        obstacles.push({ x: canvas.width + 10, y: GROUND_Y - h, w, h });
        spawnTimer = Math.max(46, Math.floor(85 - speed * 2.2 + Math.random() * 32));
      }

      // 장애물 이동 및 충돌
      for (let i = obstacles.length - 1; i >= 0; i--) {
        const ob = obstacles[i];
        ob.x -= speed;
        if (ob.x + ob.w < -10) {
          obstacles.splice(i, 1);
          continue;
        }
        const pad = 13;
        if (
          cat.x + pad < ob.x + ob.w &&
          cat.x + cat.w - pad > ob.x &&
          cat.y + pad < ob.y + ob.h &&
          cat.y + cat.h - 4 > ob.y
        ) {
          gameOver = true;
          running = false;
          cat.rotation = -0.35;
          if (score > best) {
            best = score;
            bestEl.textContent = best;
            try { localStorage.setItem("ne10o8_offline_best", String(best)); } catch (_) {}
          }
        }
      }

      score++;
      if (score % 10 === 0) {
        const shown = Math.floor(score / 10);
        scoreEl.textContent = shown;
        speed = Math.min(11, 5.2 + shown * 0.03);
      }
    }

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      drawGround();
      drawShadow();
      drawDust();
      drawCat();
      drawObstacles();

      if (!running && !gameOver) {
        ctx.fillStyle = "rgba(28, 25, 23, 0.8)";
        ctx.font = "bold 16px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("화면 터치 또는 스페이스바를 눌러 시작!", canvas.width / 2, 92);
      }
      if (gameOver) {
        ctx.fillStyle = "rgba(28, 25, 23, 0.9)";
        ctx.font = "bold 20px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("GAME OVER — 다시 하려면 탭 / 스페이스", canvas.width / 2, 92);
      }
    }

    function loop() {
      update();
      draw();
      if (running) {
        animId = requestAnimationFrame(loop);
      } else {
        animId = null;
      }
    }

    catImg.onload = draw;
    draw();
  </script>
</body>
</html>
