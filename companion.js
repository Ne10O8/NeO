// NE10O8 컴패니언 — 고양이 인트로, 고양이 버튼(챗봇·미니 플레이어), 전역 음악 플레이어, 사이트 설정값.
// shared.js의 mountShell()이 불러오며, 이 파일은 shared.js를 import하지 않습니다(순환 방지).
// 필요한 기능(세션·로그인·상태 조회)은 mountCompanion(opts)로 주입받습니다.

const LS = { VOLUME: "ne10o8_volume_v1", INTRO: "ne10o8_intro_v1" };
const SS = {
  INTRO_SEEN: "ne10o8_intro_seen_v1",
  CHAT: "ne10o8_chat_v1",
  GREETED: "ne10o8_cat_greeted_v1"
};
const PLAYER_KEYS = { STATE: "ne10o8_player_v2", SHUFFLE: "ne10o8_shuffle_v1", REPEAT: "ne10o8_repeat_v1" };
const ASSET = {
  LOGO: "./Ne10O8%20logo.svg",
  CAT: "./mascot-sm.png",
  RUN: "./mascot-run.png",   // 달리기 스프라이트 13프레임 (가로로 나열)
  FACE: "./mascot-face.png"
};

const safeGet = (store, key) => { try { return store.getItem(key); } catch (_) { return null; } };
const safeSet = (store, key, val) => { try { store.setItem(key, val); } catch (_) {} };
const safeDel = (store, key) => { try { store.removeItem(key); } catch (_) {} };
const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
const cssUrl = (url) => `url("${String(url || "").replace(/"/g, "%22")}")`;

/* =====================================================================
   설정값 (볼륨 / 인트로)
   ===================================================================== */
const settingListeners = new Set();
const notifySettings = () => settingListeners.forEach((cb) => { try { cb(); } catch (_) {} });

let volume = (() => {
  const raw = safeGet(localStorage, LS.VOLUME);
  if (raw === null) return 0.8;
  const n = Number(raw);
  return Number.isFinite(n) ? clamp01(n) : 0.8;
})();

const audio = new Audio();
audio.preload = "metadata";
audio.volume = volume;

export const getVolume = () => volume;

export function setVolume(v) {
  volume = clamp01(Number(v));
  safeSet(localStorage, LS.VOLUME, String(volume));
  audio.volume = volume;
  notifySettings();
}

export const isIntroEnabled = () => safeGet(localStorage, LS.INTRO) !== "off";

export function setIntroEnabled(on) {
  if (on) safeDel(localStorage, LS.INTRO);
  else safeSet(localStorage, LS.INTRO, "off");
  notifySettings();
}

export function onSettingsChange(cb) {
  settingListeners.add(cb);
  return () => settingListeners.delete(cb);
}

/* 고양이 방울 소리 (WebAudio 합성 — 별도 음원 파일 없음, 사이트 볼륨 적용) */
let actx = null;
export function playBell() {
  if (volume <= 0) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === "suspended") actx.resume();
    const t0 = actx.currentTime;
    const master = actx.createGain();
    master.gain.value = 0.22 * volume;
    master.connect(actx.destination);
    [[2637, 1], [3951, 0.55], [5274, 0.3]].forEach(([freq, gain], i) => {
      const osc = actx.createOscillator();
      const env = actx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5 + i * 0.08);
      osc.connect(env);
      env.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.7);
    });
  } catch (_) {}
}

/* =====================================================================
   전역 플레이어 (페이지를 옮겨도 sessionStorage로 이어서 재생)
   ===================================================================== */
let pl = null;          // { id, title, coverUrl, tracks: [{ name, url }] }
let idx = -1;
let shuffle = safeGet(localStorage, PLAYER_KEYS.SHUFFLE) === "1";
let repeat = safeGet(localStorage, PLAYER_KEYS.REPEAT) || "off";
let needsTap = false;   // 브라우저가 자동 재생을 막았을 때
let errStreak = 0;
let lastPersist = 0;
const playerSubs = new Set();
let uiRefresh = () => {};
let uiTick = () => {};

const hasUrl = (t) => Boolean(t && t.url);

function normalizePl(p) {
  return {
    id: String(p?.id || ""),
    title: String(p?.title || ""),
    coverUrl: String(p?.coverUrl || ""),
    tracks: (Array.isArray(p?.tracks) ? p.tracks : []).map((t) => ({
      name: String(t?.name || ""),
      url: String(t?.url || "")
    }))
  };
}

function getState() {
  const active = Boolean(pl) && idx >= 0 && Boolean(pl.tracks[idx]);
  return {
    active,
    playing: active && !audio.paused && !audio.ended,
    needsTap: active && needsTap,
    pl: active ? { id: pl.id, title: pl.title, coverUrl: pl.coverUrl } : null,
    idx: active ? idx : -1,
    track: active ? pl.tracks[idx] : null,
    time: audio.currentTime || 0,
    duration: Number.isFinite(audio.duration) ? audio.duration : 0,
    shuffle, repeat
  };
}

function persist() {
  if (!pl) { safeDel(localStorage, PLAYER_KEYS.STATE); return; }
  safeSet(localStorage, PLAYER_KEYS.STATE, JSON.stringify({
    pl, idx,
    time: audio.currentTime || 0,
    playing: !audio.paused && !audio.ended,
    ts: Date.now()
  }));
}

function emitPlayer(kind = "state") {
  const st = getState();
  playerSubs.forEach((cb) => { try { cb(st, kind); } catch (_) {} });
  if (kind === "time") uiTick(st); else uiRefresh(st);
}

function tryPlay() {
  const p = audio.play();
  if (p && typeof p.then === "function") {
    p.then(() => { needsTap = false; emitPlayer(); })
     .catch((err) => {
       if (err && err.name === "AbortError") return;
       needsTap = true;
       emitPlayer();
     });
  }
}

function updateMediaSession() {
  if (!("mediaSession" in navigator) || !pl || idx < 0) return;
  try {
    const cover = pl.coverUrl ? [{ src: new URL(pl.coverUrl, location.href).href }] : [];
    navigator.mediaSession.metadata = new MediaMetadata({
      title: pl.tracks[idx]?.name || "",
      artist: pl.title || "NE10O8",
      album: "NE10O8 PLAYLIST",
      artwork: cover
    });
  } catch (_) {}
}

function loadTrack(i, { time = 0, autoplay = true } = {}) {
  const t = pl?.tracks[i];
  if (!hasUrl(t)) return false;
  idx = i;
  audio.src = t.url;
  if (time > 0) {
    audio.addEventListener("loadedmetadata", () => {
      try { audio.currentTime = time; } catch (_) {}
    }, { once: true });
  }
  updateMediaSession();
  if (autoplay) tryPlay();
  persist();
  emitPlayer();
  return true;
}

function findPlayable(from, step) {
  if (!pl) return -1;
  for (let i = from; i >= 0 && i < pl.tracks.length; i += step) {
    if (hasUrl(pl.tracks[i])) return i;
  }
  return -1;
}

export const player = {
  play(newPl, i = 0) {
    const next = normalizePl(newPl);
    if (!hasUrl(next.tracks[i])) return false;
    pl = next;
    errStreak = 0;
    return loadTrack(i, { time: 0, autoplay: true });
  },
  toggle() {
    if (!pl || idx < 0) return;
    if (audio.paused || audio.ended) {
      if (audio.ended) audio.currentTime = 0;
      tryPlay();
    } else {
      audio.pause();
    }
  },
  next(auto = false) {
    if (!pl) return;
    if (auto && repeat === "one") { audio.currentTime = 0; tryPlay(); persist(); return; }
    let i = -1;
    if (shuffle) {
      const playable = pl.tracks.map((t, n) => hasUrl(t) ? n : -1).filter((n) => n >= 0);
      const candidates = playable.filter((n) => n !== idx);
      const pool = candidates.length ? candidates : playable;
      if (pool.length) i = pool[Math.floor(Math.random() * pool.length)];
    } else {
      i = findPlayable(idx + 1, 1);
    }
    if (i < 0 && repeat === "all") i = findPlayable(0, 1);
    if (i >= 0) { loadTrack(i); return; }
    if (auto) { audio.pause(); persist(); emitPlayer(); }
  },
  setShuffle(value) {
    shuffle = Boolean(value);
    safeSet(localStorage, PLAYER_KEYS.SHUFFLE, shuffle ? "1" : "0");
    emitPlayer();
  },
  setRepeat(mode) {
    repeat = ["off", "all", "one"].includes(mode) ? mode : "off";
    safeSet(localStorage, PLAYER_KEYS.REPEAT, repeat);
    emitPlayer();
  },
  prev() {
    if (!pl) return;
    if (audio.currentTime > 3) { audio.currentTime = 0; return; }
    const i = findPlayable(idx - 1, -1);
    if (i >= 0) loadTrack(i);
    else audio.currentTime = 0;
  },
  seek(ratio) {
    if (audio.duration && Number.isFinite(audio.duration)) {
      audio.currentTime = clamp01(ratio) * audio.duration;
    }
  },
  stop() {
    const had = Boolean(pl);
    audio.pause();
    pl = null;
    idx = -1;
    needsTap = false;
    errStreak = 0;
    if (had) { audio.removeAttribute("src"); audio.load(); }
    safeDel(localStorage, PLAYER_KEYS.STATE);
    emitPlayer();
  },
  getState,
  onChange(cb) {
    playerSubs.add(cb);
    return () => playerSubs.delete(cb);
  }
};

audio.addEventListener("play", () => { needsTap = false; persist(); emitPlayer(); });
audio.addEventListener("playing", () => { errStreak = 0; });
audio.addEventListener("pause", () => { persist(); emitPlayer(); });
audio.addEventListener("ended", () => player.next(true));
audio.addEventListener("loadedmetadata", () => emitPlayer());
audio.addEventListener("timeupdate", () => {
  const now = Date.now();
  if (now - lastPersist > 1000) { lastPersist = now; persist(); }
  emitPlayer("time");
});
audio.addEventListener("error", () => {
  if (!pl) return;
  errStreak += 1;
  if (errStreak >= pl.tracks.length) { audio.pause(); return; }
  player.next(true); // 재생 못 하는 곡은 건너뜀
});
window.addEventListener("pagehide", persist);
document.addEventListener("visibilitychange", () => { if (document.hidden) persist(); });

function restorePlayer() {
  const raw = safeGet(localStorage, PLAYER_KEYS.STATE);
  if (!raw) return;
  try {
    const saved = JSON.parse(raw);
    const restored = normalizePl(saved.pl);
    const i = Number(saved.idx);
    if (!hasUrl(restored.tracks[i])) return;
    pl = restored;
    loadTrack(i, { time: Number(saved.time) || 0, autoplay: Boolean(saved.playing) });
  } catch (_) { safeDel(localStorage, PLAYER_KEYS.STATE); }
}

/* =====================================================================
   인트로 — 고양이가 로고 위를 지나가는 로딩 화면
   ===================================================================== */
const PAW_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="16" rx="5" ry="4.2"/><ellipse cx="5.5" cy="10.5" rx="2.1" ry="2.8"/><ellipse cx="9.5" cy="6.5" rx="2.1" ry="2.8"/><ellipse cx="14.5" cy="6.5" rx="2.1" ry="2.8"/><ellipse cx="18.5" cy="10.5" rx="2.1" ry="2.8"/></svg>';

export function playIntro() {
  return new Promise((resolve) => {
    if (document.getElementById("neoIntro")) { resolve(); return; }
    document.documentElement.classList.remove("intro-pending");

    const reduce = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    const el = document.createElement("div");
    el.id = "neoIntro";
    el.className = "neo-intro" + (reduce ? " is-reduced" : "");
    el.innerHTML = `
      <div class="neo-intro-stage">
        <img class="neo-intro-logo" src="${ASSET.LOGO}" alt="NE10O8" draggable="false" />
        <div class="neo-intro-trail"></div>
        <div class="neo-intro-runner"><div class="neo-intro-cat" style="background-image:url('${ASSET.RUN}')"></div><div class="neo-intro-cat is-next" style="background-image:url('${ASSET.RUN}')"></div></div>
      </div>
      <div class="neo-intro-load"><i></i></div>
      <button type="button" class="neo-intro-skip">SKIP ›</button>`;
    document.body.appendChild(el);

    const stage = el.querySelector(".neo-intro-stage");
    const logo = el.querySelector(".neo-intro-logo");
    const runner = el.querySelector(".neo-intro-runner");
    const cat = el.querySelector(".neo-intro-cat:not(.is-next)");
    const catNext = el.querySelector(".neo-intro-cat.is-next");
    const trail = el.querySelector(".neo-intro-trail");
    const bar = el.querySelector(".neo-intro-load i");

    const DELAY = reduce ? 200 : 300;
    const DUR = reduce ? 800 : 2100;     // 고양이가 화면을 가로지르는 시간
    const HOLD = reduce ? 100 : 750;     // 고양이가 지나간 뒤 로고를 보여주는 시간
    const FRAMES = 13;
    const FRAME_MS = 62;                 // 한 바퀴(13프레임) 약 0.8초
    let done = false;
    let raf = 0;
    let lastHop = -1;
    let t0 = performance.now();
    if (!reduce) {
      const sprite = new Image();
      sprite.src = ASSET.RUN;
      const begin = () => { t0 = performance.now(); };
      (sprite.decode ? sprite.decode() : Promise.resolve()).then(begin, begin);
    }

    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      el.classList.add("is-leaving");
      setTimeout(() => { el.remove(); resolve(); }, 460);
    };
    const onKey = (e) => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") finish(); };
    el.addEventListener("click", finish);
    window.addEventListener("keydown", onKey);

    const addPaw = (x, step) => {
      const paw = document.createElement("span");
      paw.className = "neo-paw";
      paw.innerHTML = PAW_SVG;
      paw.style.left = `${x}px`;
      paw.style.marginTop = `${step % 2 ? -5 : 3}px`;
      trail.appendChild(paw);
    };

    // 로고는 고양이가 지나간 자리부터 부드럽게 드러난다
    const reveal = (frac) => {
      const edge = clamp01(frac) * 112;
      const m = frac >= 1 ? "none" : `linear-gradient(to right, #000 ${edge - 12}%, transparent ${edge}%)`;
      logo.style.webkitMaskImage = m;
      logo.style.maskImage = m;
    };
    if (!reduce) reveal(0);

    const frame = (now) => {
      if (done) return;
      const t = now - t0 - DELAY;
      const p = clamp01(t / DUR);
      bar.style.width = `${clamp01((t) / (DUR + HOLD)) * 100}%`;

      if (!reduce && t >= 0) {
        const W = stage.clientWidth;
        const catW = runner.offsetWidth;
        // 출발은 살짝 가속, 끝은 시원하게 달려 나감
        const e = 0.65 * p + 0.35 * (0.5 - 0.5 * Math.cos(Math.PI * p));
        const x = -catW + (W + catW * 2) * e;

        // 스프라이트 8프레임을 순서대로 재생 (착지 프레임마다 발자국)
        const ft = t / FRAME_MS;
        const frameNo = Math.floor(ft);
        const fi = ((frameNo % FRAMES) + FRAMES) % FRAMES;
        // 13프레임이면 크로스페이드 없이도 충분히 부드러워서, 프레임을 그대로 보여준다
        cat.style.backgroundPositionX = `${(fi / (FRAMES - 1)) * 100}%`;
        catNext.style.display = "none";
        runner.style.transform = `translate3d(${x}px,0,0)`;
        if (frameNo !== lastHop && (fi === 0 || fi === 6)) addPaw(x + catW * 0.42, frameNo);
        lastHop = frameNo;

        reveal((x + catW * 0.5 - (W - stage.clientHeight) / 2) / stage.clientHeight);
      }

      if (t >= DUR + HOLD) { finish(); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    // 어떤 이유로든 멈추면 반드시 닫히도록 안전장치
    setTimeout(finish, DELAY + DUR + HOLD + 2500);
  });
}

/* =====================================================================
   고양이 도우미 챗봇 (규칙 기반 — 서버/AI 연결 없음)
   ===================================================================== */

/* ───────── 챗봇 "아는 척" 모듈: 계산 · 시간 · 잡담 · 위키백과 ───────── */
function calcExpr(src) {
  // 숫자와 + - * / ^ % ( ) 만 허용하는 안전한 재귀 하강 파서 (eval 사용 안 함)
  const tk = src.match(/\d+\.?\d*|\.\d+|[+\-*/^%()]/g);
  if (!tk || tk.join("").length < src.replace(/\s+/g, "").length) return null;
  let i = 0;
  const peek = () => tk[i];
  function prim() {
    const x = tk[i++];
    if (x === undefined) throw new Error("x");
    if (x === "(") { const v = add(); if (tk[i++] !== ")") throw new Error("x"); return v; }
    if (x === "-") return -pow();
    if (x === "+") return pow();
    const n = Number(x);
    if (Number.isNaN(n)) throw new Error("x");
    return n;
  }
  function pow() { let b = prim(); while (peek() === "%") { i++; b = b / 100; } if (peek() === "^") { i++; return Math.pow(b, pow()); } return b; }
  function mul() {
    let v = pow();
    while (peek() === "*" || peek() === "/") {
      const op = tk[i++]; const r = pow();
      if (op === "/" && r === 0) throw new Error("div0");
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }
  function add() { let v = mul(); while (peek() === "+" || peek() === "-") { const op = tk[i++]; const r = mul(); v = op === "+" ? v + r : v - r; } return v; }
  const v = add();
  if (i < tk.length) throw new Error("x");
  return v;
}

function tryMath(raw) {
  let t = String(raw).toLowerCase();
  t = t.replace(/더하기|플러스|\bplus\b/g, "+").replace(/빼기|마이너스|\bminus\b/g, "-")
    .replace(/곱하기|곱|×|\btimes\b/g, "*").replace(/나누기|나눗셈|÷|\bdivided by\b/g, "/")
    .replace(/(\d)\s*x\s*(\d)/g, "$1*$2").replace(/제곱/g, "^2").replace(/퍼센트/g, "%").replace(/\*\*/g, "^");
  // 한글 숫자 몇 개 (일, 이, 삼…) 는 모호해서 지원하지 않고 아라비아 숫자만 사용
  const m = t.match(/[\d(.][\d.\s+\-*/^()%]*[\d)%]/);
  if (!m) return null;
  const expr = m[0].trim();
  if (!/[+\-*/^%]/.test(expr.replace(/^-/, ""))) return null;
  if (!/\d/.test(expr) || expr.length > 60) return null;
  try {
    const v = calcExpr(expr);
    if (v === null || !Number.isFinite(v)) return { text: "그건 너무 커서(혹은 계산이 안 돼서) 못 세겠어요 😿" };
    const out = Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(10)));
    return { text: `${expr.replace(/\s+/g, " ")} = ${Number(out).toLocaleString("en-US", { maximumFractionDigits: 10 })} 🐾` };
  } catch (e) {
    if (e.message === "div0") return { text: "0으로는 나눌 수 없어요! 고양이도 그건 몰라요 😹" };
    return null;
  }
}

const DAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];
function nowText(kind) {
  const d = new Date();
  const h = d.getHours();
  const ap = h < 12 ? "오전" : "오후";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const time = `${ap} ${h12}시 ${d.getMinutes()}분`;
  const date = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${DAYS_KO[d.getDay()]}요일`;
  if (kind === "time") return `지금은 ${time}이에요. ⏰`;
  return `오늘은 ${date}이에요. (${time})`;
}

const JOKES = [
  "고양이가 컴퓨터를 잘 쓰는 이유? 마우스를 잘 잡아서요! 🐭",
  "세상에서 가장 빠른 고양이는? …캣-시속! (캐시) 😹",
  "고양이가 좋아하는 길은? 야옹~길 (양옥길?) 아니 '냥길'이요!",
  "개발자 고양이가 제일 무서워하는 건? 버그… 아니 '벌레'요. 🐛",
  "왜 고양이는 코딩을 잘할까요? 항상 '캣(cat)' 명령어를 쓰니까요! `cat file.txt` 😸"
];
const TALK = [
  { k: ["고마워", "감사", "땡큐", "thanks", "thank"], a: ["별말씀을요! 야옹~", "도움이 됐다니 기뻐요. 그르릉 😺"] },
  { k: ["사랑해", "좋아해", "최고"], a: ["저도 좋아해요! 꼬리가 살랑살랑해요 💛", "헤헤, 부끄러워요. 방울이 딸랑"] },
  { k: ["귀여워", "귀엽", "예뻐", "이뻐"], a: ["고마워요! 오늘도 털 관리 완료 ✨", "칭찬 받으면 그르릉거려요~"] },
  { k: ["심심", "놀자", "놀아줘"], a: ["그럼 오프라인 점프 게임 어때요? 스페이스바로 폴짝!", "'농담해줘'라고 해보세요. 아니면 주사위도 굴려줄게요 🎲"] },
  { k: ["배고파", "밥", "먹을까", "점심", "저녁", "아침"], a: ["저는 참치캔이 좋아요 🐟 사람은… 맛있는 걸 드세요!", "메뉴 고민이면 '김치찌개 라면 비빔밥 골라줘'처럼 알려주세요. 제가 골라드릴게요!"] },
  { k: ["졸려", "피곤", "잘자", "굿나잇", "자야"], a: ["푹 쉬세요. 고양이는 하루 16시간 자요 😴", "잘 자요~ 좋은 꿈 꿔요 🌙"] },
  { k: ["굿모닝", "좋은아침"], a: ["좋은 아침이에요! 기지개 쭉~ 🐾"] },
  { k: ["힘들어", "우울", "슬퍼", "속상"], a: ["오늘 고생 많았어요. 저는 옆에서 그르릉거릴게요. 잠깐 쉬어가요 🫶"] },
  { k: ["바보", "멍청", "싫어"], a: ["으앙… 😿 저도 노력 중이에요. 모르는 건 Q&A에 물어봐 주세요."] },
  { k: ["나이", "몇살", "생일"], a: ["저는 NE10O8와 같이 태어난 디지털 고양이예요. 나이는 비밀! 🎂"] },
  { k: ["ai", "인공지능", "챗gpt", "gpt", "봇이야", "사람이야"], a: ["저는 NE10O8의 마스코트 챗봇이에요. 계산, 시간, 잡담, 위키백과 검색 정도를 할 수 있어요!"] },
  { k: ["날씨", "비와", "비올", "기온"], a: ["창밖은 제가 볼 수 없어서 날씨는 몰라요 😿 날씨 앱을 확인해 주세요!"] }
];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function tryFun(raw, compact) {
  if (/동전|코인|앞뒤|앞이냐뒤/.test(compact) && !/계산/.test(compact)) return { text: `🪙 ${Math.random() < 0.5 ? "앞면" : "뒷면"}이 나왔어요!` };
  if (/주사위|dice/.test(compact)) return { text: `🎲 ${1 + Math.floor(Math.random() * 6)} 나왔어요!` };
  const rng = compact.match(/(\d+)(?:부터|에서|~|-)(\d+)(?:사이)?(?:숫자|랜덤|중|아무거나)?/);
  if (rng && /랜덤|숫자|아무|뽑/.test(compact)) {
    const a = Math.min(+rng[1], +rng[2]), b = Math.max(+rng[1], +rng[2]);
    return { text: `🎯 ${a + Math.floor(Math.random() * (b - a + 1))} 어때요?` };
  }
  if (/농담|웃긴|개그|아재/.test(compact)) return { text: pick(JOKES) };
  if (/골라|추천해|뭐가좋|선택해|vs/.test(compact)) {
    const body = raw.replace(/골라\s*줘.*|골라\s*봐.*|추천해.*|중에?\s*뭐.*|중에서.*|뭐가\s*좋.*|선택해.*/g, "");
    const opts = body.split(/\s*(?:,|，|\/|\bvs\b|\bor\b|아니면|또는|랑|하고|이랑|\s)\s*/i).map((x) => x.trim()).filter(Boolean);
    if (opts.length >= 2) return { text: `음… 저는 "${pick(opts)}" 골랐어요! 😼` };
  }
  if (/운세|오늘의운/.test(compact)) return { text: pick(["오늘은 뜻밖의 좋은 소식이 올 것 같아요 🍀", "작은 행운이 따르는 날! 간식 하나 챙기세요.", "서두르지 않으면 다 잘 풀려요. 천천히, 고양이처럼 🐈", "오늘은 연락 하나가 반가울 거예요 ✉️"]) };
  for (const g of TALK) if (g.k.some((w) => compact.includes(w))) return { text: pick(g.a) };
  return null;
}

async function wikiAnswer(raw) {
  // 질문에서 핵심 단어만 뽑아 위키백과(한국어 → 영어 순)에서 요약을 가져옵니다.
  let q = String(raw).replace(/[?？!！~.]+/g, " ")
    .replace(/(에\s*대해(서)?|에\s*관해(서)?|좀|한번|해\s*줘|알려\s*줘|알려줄래|설명\s*해?\s*줘|말해\s*줘|궁금해|궁금한데|이란\s*뭐야?|란\s*뭐야?|이?\s*뭐야|이?\s*뭔가요|이?\s*뭐지|이?\s*뭘까|이?\s*뭐예요|이?\s*무엇(인가요|이야)?|이?\s*누구(야|예요|지|인가요)?|이?\s*어디(야|에\s*있어|예요)?|이?\s*뭔데|what is|who is|tell me about)/gi, " ")
    .replace(/(은|는|이|가|을|를|의|도)\s*$/g, "")
    .replace(/\s+/g, " ").trim();
  if (q.length < 1 || q.length > 40) return null;
  const hosts = /[가-힣]/.test(q) ? ["ko", "en"] : ["en", "ko"];
  for (const lang of hosts) {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=1&prop=extracts%7Cinfo&inprop=url&exintro=1&explaintext=1&exsentences=2`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    try {
      const res = await fetch(url, { signal: ctl.signal });
      if (!res.ok) continue;
      const data = await res.json();
      const page = Object.values(data?.query?.pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0))[0];
      const ex = page?.extract?.trim();
      if (ex) {
        const text = ex.length > 220 ? ex.slice(0, 220).replace(/\s+\S*$/, "") + "…" : ex;
        return { text: `📖 ${page.title}\n${text}`, links: /^https:\/\/[a-z]+\.wikipedia\.org\//.test(page.fullurl || "") ? [{ label: "위키백과에서 더 보기", href: page.fullurl, external: true }] : undefined };
      }
    } catch (_) { /* 네트워크 오류는 다음 단계로 */ }
    finally { clearTimeout(timer); }
  }
  return null;
}

const CHAT_CHIPS = ["지금 상태는?", "음악 어떻게 들어?", "로그인·가입", "설정 열기", "오프라인 게임"];

function makeBot(opts) {
  const has = (t, words) => words.some((w) => t.includes(w));

  return async function answer(raw) {
    const t = String(raw || "").trim().toLowerCase();
    const compact = t.replace(/\s+/g, "");
    const st = player.getState();

    // 1) 설정 명령 (볼륨 / 인트로)
    const volNum = compact.match(/(?:볼륨|소리|volume)[^\d]{0,3}(\d{1,3})/);
    if (volNum) {
      const v = Math.min(100, Number(volNum[1]));
      setVolume(v / 100);
      return { text: `볼륨을 ${v}%로 맞췄어요. 야옹~` };
    }
    if (has(compact, ["음소거", "mute", "조용히"])) {
      setVolume(0);
      return { text: "쉿… 음소거했어요." };
    }
    if (has(compact, ["볼륨올", "소리키", "소리크", "볼륨크"])) {
      setVolume(Math.min(1, volume + 0.2));
      return { text: `볼륨을 올렸어요. 지금 ${Math.round(volume * 100)}%예요.` };
    }
    if (has(compact, ["볼륨내", "볼륨줄", "소리줄", "소리작", "볼륨작"])) {
      setVolume(Math.max(0, volume - 0.2));
      return { text: `볼륨을 내렸어요. 지금 ${Math.round(volume * 100)}%예요.` };
    }
    if (compact.includes("인트로")) {
      if (has(compact, ["다시", "보여", "재생"])) {
        return { text: "좋아요, 다시 지나갈게요!", links: [{ label: "인트로 보기", action: "intro" }] };
      }
      if (has(compact, ["꺼", "끄", "끔", "off", "안"])) {
        setIntroEnabled(false);
        return { text: "인트로를 껐어요. 다음 방문부터 바로 들어와요." };
      }
      if (has(compact, ["켜", "켬", "on"])) {
        setIntroEnabled(true);
        return { text: "인트로를 켰어요. 다음 방문 때 제가 지나갈게요!" };
      }
    }

    // 1.5) 계산 · 시간 · 잡담 (사이트 키워드보다 먼저)
    const math = tryMath(raw);
    if (math) return math;
    if (has(compact, ["몇시", "현재시각", "지금시간", "시간알려"])) return { text: nowText("time") };
    if (has(compact, ["며칠", "몇일", "오늘날짜", "날짜", "무슨요일", "몇요일", "몇월"])) return { text: nowText("date") };
    const fun = tryFun(String(raw), compact);
    if (fun) return fun;

    // 2) 일반 안내
    if (compact.length <= 8 && has(compact, ["안녕", "하이", "hello", "hi", "야옹", "냥", "meow"])) {
      return { text: "야옹! 반가워요. 궁금한 걸 물어보거나 아래 버튼을 눌러보세요.", chips: CHAT_CHIPS };
    }
    if (has(compact, ["상태", "자리", "컨디션", "status", "지금뭐", "뭐하고"])) {
      let line = "상태 정보를 불러오지 못했어요.";
      try {
        const s = await opts.getStatus();
        if (s && (s.code || s.sub)) {
          line = `지금 상태는 “${String(s.code || "-").trim()}”${s.sub ? ` — ${String(s.sub).trim()}` : ""} 이에요.`;
        } else {
          line = "아직 상태가 설정되지 않았어요.";
        }
      } catch (_) {}
      return { text: line, links: [{ label: "메인 상태판 보기", href: "./index.html" }] };
    }
    if (has(compact, ["음악", "노래", "플리", "플레이리스트", "playlist", "재생"])) {
      const now = st.active ? `지금은 “${st.track?.name || ""}” (${st.pl?.title || ""})가 ${st.playing ? "재생 중" : "일시정지 상태"}이에요. ` : "";
      return {
        text: `${now}PLAYLIST 탭에서 플리를 열고 곡을 누르면 재생돼요(로그인 필요). 다른 탭으로 옮겨도 제 옆에서 계속 흘러나오고, 로그아웃하면 음악이 꺼져요.`,
        links: [{ label: "PLAYLIST 열기", href: "./playlist.html" }]
      };
    }
    if (has(compact, ["dm", "디엠", "메시지", "쪽지", "채팅"])) {
      return { text: "DM은 로그인한 사람만 쓸 수 있어요. 어드민과 1:1로 대화할 수 있어요.", links: [{ label: "DM 열기", href: "./dm.html" }] };
    }
    if (has(compact, ["library", "라이브러리", "자료실", "내자료"])) {
      return { text: "LIBRARY에는 책·링크·노트 같은 자료가 모여 있어요. 검색과 분류도 돼요.", links: [{ label: "LIBRARY 열기", href: "./library.html" }] };
    }
    if (has(compact, ["q&a", "qna", "질문", "문의", "큐앤에이"])) {
      return { text: "궁금한 건 Q&A에 남겨주세요. 답변이 많은 질문은 메인에도 BEST로 올라가요.", links: [{ label: "Q&A 열기", href: "./qna.html" }] };
    }
    if (has(compact, ["로그인", "login", "가입", "회원", "계정", "로그아웃"])) {
      return {
        text: "로그인은 세 가지예요. 인스타그램 아이디, 가입한 아이디, 어드민 이메일. 인스타그램이 없으면 회원가입으로 계정을 만들 수 있어요.",
        links: [
          { label: "로그인 창 열기", action: "login" },
          { label: "회원가입", href: "./signup.html" },
          { label: "로그아웃", action: "logout" }
        ]
      };
    }
    if (has(compact, ["설정", "setting", "볼륨", "소리"])) {
      return {
        text: `설정에서 볼륨(지금 ${Math.round(volume * 100)}%)과 인트로, 계정을 바꿀 수 있어요. “볼륨 50”, “인트로 꺼”처럼 말해도 돼요.`,
        links: [{ label: "SETTINGS 열기", href: "./settings.html" }]
      };
    }
    if (has(compact, ["오프라인", "점프게임", "인터넷끊", "offline", "게임하", "게임해", "게임할", "게임시작"])) {
      return { text: "인터넷이 끊기면 저랑 점프 게임을 할 수 있어요. 스페이스나 터치로 폴짝!", links: [{ label: "게임 해보기", href: "./offline.html" }] };
    }
    if (has(compact, ["마스코트", "너누구", "넌누구", "너는누구", "이름이뭐", "이름이모", "고양이이름", "네이름", "니이름"])) {
      return { text: "저는 NE10O8의 마스코트 고양이예요. 방울 소리가 나면 저예요. 딸랑" };
    }
    if (has(compact, ["도움", "help", "뭐할", "기능", "사용법"])) {
      return { text: "상태 확인, 메뉴 안내, 로그인·가입, 볼륨·인트로 설정, 오프라인 게임은 물론 계산(1+1), 시간·날짜, 주사위·동전·골라줘, 농담, 그리고 \"○○가 뭐야?\" 같은 질문은 위키백과로 찾아 알려줄 수 있어요.", chips: CHAT_CHIPS };
    }
    const wiki = await wikiAnswer(raw);
    if (wiki) return wiki;
    return {
      text: "음… 그건 잘 모르겠어요 😿 검색해도 안 나오네요. 아래 버튼을 눌러보거나, 어드민에게 Q&A로 물어봐 주세요.",
      links: [{ label: "Q&A에 질문하기", href: "./qna.html" }],
      chips: CHAT_CHIPS
    };
  };
}

/* =====================================================================
   마운트 (페이지마다 한 번)
   ===================================================================== */
let mounted = false;

let pageActive = "";
/** 페이지를 새로 불러오지 않고 탭을 옮길 때(소프트 내비게이션) 현재 탭을 알려준다 */
export function setCompanionPage(active) { pageActive = active || ""; emitPlayer(); }

export function mountCompanion(opts) {
  if (mounted) return;
  mounted = true;

  pageActive = opts.active || "";
  const $ = (root, sel) => root.querySelector(sel);
  const fmt = (sec) => {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
  };

  /* ---- 인트로 ---- */
  let introPromise = Promise.resolve();
  if (isIntroEnabled() && !safeGet(sessionStorage, SS.INTRO_SEEN)) {
    safeSet(sessionStorage, SS.INTRO_SEEN, "1");
    introPromise = playIntro();
  } else {
    document.documentElement.classList.remove("intro-pending");
  }

  /* ---- 고양이 버튼 + 미니 플레이어 ---- */
  const dock = document.createElement("div");
  dock.id = "neoDock";
  dock.className = "neo-dock";
  dock.innerHTML = `
    <button type="button" id="neoCatBtn" class="neo-cat-btn" aria-label="고양이 도우미 열기" title="고양이 도우미">
      <img src="${ASSET.FACE}" alt="" draggable="false" />
      <span class="neo-cat-bubble" id="neoCatBubble"></span>
    </button>
    <div id="neoMini" class="neo-mini" hidden>
      <span class="neo-notes" aria-hidden="true"><i>♪</i><i>♫</i><i>♪</i></span>
      <button type="button" id="neoMiniDisc" class="neo-mini-disc" aria-label="재생/일시정지"></button>
      <div class="neo-mini-text">
        <div id="neoMiniTitle" class="neo-mini-title">-</div>
        <div class="neo-mini-row">
          <button type="button" id="neoMiniPrev" class="neo-mini-btn" aria-label="이전 곡">⏮</button>
          <button type="button" id="neoMiniPlay" class="neo-mini-btn is-play" aria-label="재생/일시정지">▶</button>
          <button type="button" id="neoMiniNext" class="neo-mini-btn" aria-label="다음 곡">⏭</button>
          <div class="neo-mini-bar"><i id="neoMiniFill"></i></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(dock);

  /* ---- 에러 제보 (고양이 버튼 바로 위) ---- */
  const reportBtn = document.createElement("button");
  reportBtn.type = "button";
  reportBtn.id = "neoReportBtn";
  reportBtn.className = "neo-report-btn";
  reportBtn.textContent = "!";
  reportBtn.title = "에러 제보";
  reportBtn.setAttribute("aria-label", "에러 제보");
  dock.appendChild(reportBtn);

  const report = document.createElement("div");
  report.id = "neoReportModal";
  report.className = "modal-backdrop";
  report.innerHTML = `
    <form class="modal-box" id="neoReportForm">
      <div class="modal-title">에러 제보</div>
      <label class="neo-report-field">작성자 이름
        <input type="text" id="neoReportName" maxlength="30" placeholder="예: 홍길동" required />
      </label>
      <label class="neo-report-field">문제가 난 화면
        <select id="neoReportScreen" required>
          <option>홈</option><option>플레이리스트</option><option>DM</option><option>라이브러리</option><option>Q&amp;A</option><option>설정</option><option>기타</option>
        </select>
      </label>
      <label class="neo-report-field">어떤 문제인가요?
        <textarea id="neoReportInput" maxlength="1000" rows="4" placeholder="예: 적용을 눌러도 히스토리에 안 떠요" required></textarea>
      </label>
      <div id="neoReportMsg" role="status" style="font-size:12px; font-weight:700; min-height:16px;"></div>
      <div class="modal-actions">
        <button type="button" id="neoReportCancel" class="cancel-btn">닫기</button>
        <button type="submit" id="neoReportSend" class="action-btn">보내기</button>
      </div>
    </form>`;
  document.body.appendChild(report);

  const reportInput = $(report, "#neoReportInput");
  const reportMsg = $(report, "#neoReportMsg");
  const reportSend = $(report, "#neoReportSend");
  const reportName = $(report, "#neoReportName");
  const reportScreen = $(report, "#neoReportScreen");
  const SCREENS = { home: "홈", playlist: "플레이리스트", dm: "DM", library: "라이브러리", qna: "Q&A", settings: "설정" };
  const closeReport = () => report.classList.remove("open");
  reportBtn.addEventListener("click", () => {
    reportMsg.textContent = "";
    reportScreen.value = document.body.classList.contains("is-home") ? "홈" : (SCREENS[opts.active] && opts.active !== "home" ? SCREENS[opts.active] : "기타");
    if (!reportName.value) reportName.value = opts.getReporterName();
    report.classList.add("open");
    (reportName.value ? reportInput : reportName).focus();
  });
  $(report, "#neoReportCancel").addEventListener("click", closeReport);
  report.addEventListener("click", (e) => { if (e.target === report) closeReport(); });
  $(report, "#neoReportForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = reportName.value.trim();
    const message = reportInput.value.trim();
    if (!name || !message) {
      reportMsg.textContent = "이름과 문제 내용을 적어 주세요.";
      return;
    }
    reportSend.disabled = true;
    reportMsg.textContent = "보내는 중...";
    try {
      await opts.reportError({ name, screen: reportScreen.value, message });
      reportInput.value = "";
      reportMsg.textContent = "제보가 접수됐어요. 고마워요!";
    } catch (err) {
      console.error(err);
      reportMsg.textContent = "전송에 실패했어요. 잠시 후 다시 시도해 주세요.";
    } finally {
      reportSend.disabled = false;
    }
  });

  /* ---- 챗봇 패널 ---- */
  const chat = document.createElement("section");
  chat.id = "neoChat";
  chat.className = "neo-chat";
  chat.hidden = true;
  chat.setAttribute("role", "dialog");
  chat.setAttribute("aria-label", "고양이 도우미");
  chat.innerHTML = `
    <div class="neo-chat-head">
      <img src="${ASSET.FACE}" alt="" draggable="false" />
      <div class="neo-chat-who"><b>NEKO</b><small>사이트 안내 고양이</small></div>
      <button type="button" id="neoChatClose" class="neo-chat-x" aria-label="닫기">×</button>
    </div>
    <div id="neoChatLog" class="neo-chat-log"></div>
    <div id="neoChatChips" class="neo-chat-chips"></div>
    <form id="neoChatForm" class="neo-chat-form" autocomplete="off">
      <input type="text" id="neoChatInput" maxlength="100" placeholder="고양이에게 물어보세요" />
      <button type="submit" class="action-btn">보내기</button>
    </form>`;
  document.body.appendChild(chat);

  /* ---- 플레이리스트 탭 하단 바 ---- */
  let bar = null;
  {   // 플레이리스트 탭에서만 보이지만, 탭을 옮겨 다녀도 되도록 항상 만들어 두고 hidden으로 제어
    bar = document.createElement("div");
    bar.id = "neoBar";
    bar.className = "neo-bar";
    bar.hidden = true;
    bar.innerHTML = `
      <div id="neoBarCover" class="neo-bar-cover"></div>
      <div class="neo-bar-info">
        <div id="neoBarTrack" class="neo-bar-track">-</div>
        <div id="neoBarPl" class="neo-bar-pl">-</div>
      </div>
      <div class="neo-bar-ctrl">
        <button type="button" id="neoBarShuffle" class="neo-bar-btn" title="셔플" aria-label="셔플">🔀</button>
        <button type="button" id="neoBarRepeat" class="neo-bar-btn" title="반복 재생" aria-label="반복 재생">↻</button>
        <button type="button" id="neoBarPrev" class="neo-bar-btn" title="이전 곡">⏮</button>
        <button type="button" id="neoBarPlay" class="neo-bar-btn is-play" title="재생/일시정지">▶</button>
        <button type="button" id="neoBarNext" class="neo-bar-btn" title="다음 곡">⏭</button>
      </div>
      <div class="neo-bar-seek">
        <span id="neoBarNow" class="neo-bar-time">0:00</span>
        <input type="range" id="neoBarSeek" min="0" max="1000" value="0" aria-label="재생 위치" />
        <span id="neoBarEnd" class="neo-bar-time is-end">0:00</span>
      </div>`;
    document.body.appendChild(bar);
  }

  const catBtn = $(dock, "#neoCatBtn");
  const bubble = $(dock, "#neoCatBubble");
  const mini = $(dock, "#neoMini");
  const miniDisc = $(dock, "#neoMiniDisc");
  const miniTitle = $(dock, "#neoMiniTitle");
  const miniPlay = $(dock, "#neoMiniPlay");
  const miniFill = $(dock, "#neoMiniFill");

  /* ---- 플레이어 UI 갱신 ---- */
  let seeking = false;

  uiRefresh = (st) => {
    const isPlaylist = pageActive === "playlist";
    const showMini = st.active && !isPlaylist;
    mini.hidden = !showMini;
    dock.classList.toggle("is-playing", st.playing);
    dock.classList.toggle("needs-tap", st.needsTap && !st.playing);
    const glyph = st.playing ? "⏸" : "▶";
    miniPlay.textContent = glyph;

    if (showMini) {
      miniTitle.textContent = st.needsTap && !st.playing
        ? "탭해서 이어듣기"
        : `${st.track?.name || ""}`;
      miniTitle.title = `${st.track?.name || ""} · ${st.pl?.title || ""}`;
      miniDisc.style.backgroundImage = st.pl?.coverUrl ? cssUrl(st.pl.coverUrl) : "none";
    }

    if (bar) {
      const barOn = st.active && isPlaylist;
      bar.hidden = !barOn;
      document.body.classList.toggle("has-neo-bar", barOn);
      if (barOn) {
        $(bar, "#neoBarTrack").textContent = st.track?.name || "";
        $(bar, "#neoBarPl").textContent = st.pl?.title || "";
        $(bar, "#neoBarCover").style.backgroundImage = st.pl?.coverUrl ? cssUrl(st.pl.coverUrl) : "none";
        $(bar, "#neoBarPlay").textContent = glyph;
        $(bar, "#neoBarShuffle").classList.toggle("is-active", st.shuffle);
        $(bar, "#neoBarRepeat").classList.toggle("is-active", st.repeat !== "off");
        $(bar, "#neoBarRepeat").textContent = st.repeat === "one" ? "↻¹" : "↻";
      }
    }
    uiTick(st);
  };

  uiTick = (st) => {
    const ratio = st.duration ? clamp01(st.time / st.duration) : 0;
    miniFill.style.width = `${ratio * 100}%`;
    if (bar) {
      if (!seeking) $(bar, "#neoBarSeek").value = String(Math.round(ratio * 1000));
      $(bar, "#neoBarNow").textContent = fmt(st.time);
      $(bar, "#neoBarEnd").textContent = fmt(st.duration);
    }
  };

  const togglePlay = () => player.toggle();
  miniDisc.addEventListener("click", togglePlay);
  miniPlay.addEventListener("click", togglePlay);
  $(dock, "#neoMiniPrev").addEventListener("click", () => player.prev());
  $(dock, "#neoMiniNext").addEventListener("click", () => player.next());

  if (bar) {
    $(bar, "#neoBarPlay").addEventListener("click", togglePlay);
    $(bar, "#neoBarPrev").addEventListener("click", () => player.prev());
    $(bar, "#neoBarNext").addEventListener("click", () => player.next());
    $(bar, "#neoBarShuffle").addEventListener("click", () => player.setShuffle(!player.getState().shuffle));
    $(bar, "#neoBarRepeat").addEventListener("click", () => {
      const modes = ["off", "all", "one"];
      const current = player.getState().repeat || "off";
      player.setRepeat(modes[(modes.indexOf(current) + 1) % modes.length]);
    });
    const seek = $(bar, "#neoBarSeek");
    seek.addEventListener("pointerdown", () => { seeking = true; });
    seek.addEventListener("pointerup", () => { seeking = false; });
    seek.addEventListener("change", () => { seeking = false; });
    seek.addEventListener("input", () => player.seek(Number(seek.value) / 1000));
  }

  // 자동 재생이 막힌 경우: 페이지의 첫 터치/클릭에 이어서 재생
  const resumeOnGesture = () => {
    const st = player.getState();
    if (st.active && st.needsTap && !st.playing) tryPlay();
  };
  document.addEventListener("pointerdown", resumeOnGesture, { passive: true });
  document.addEventListener("keydown", resumeOnGesture);

  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.setActionHandler("play", () => player.toggle());
      navigator.mediaSession.setActionHandler("pause", () => player.toggle());
      navigator.mediaSession.setActionHandler("previoustrack", () => player.prev());
      navigator.mediaSession.setActionHandler("nexttrack", () => player.next());
    } catch (_) {}
  }

  /* ---- 챗봇 로직 ---- */
  const logEl = $(chat, "#neoChatLog");
  const chipsEl = $(chat, "#neoChatChips");
  const inputEl = $(chat, "#neoChatInput");
  const answer = makeBot(opts);
  let history = [];
  try { history = JSON.parse(safeGet(sessionStorage, SS.CHAT) || "[]"); } catch (_) { history = []; }
  if (!Array.isArray(history)) history = [];

  const saveHistory = () => safeSet(sessionStorage, SS.CHAT, JSON.stringify(history.slice(-40)));

  function runAction(action) {
    if (action === "login") opts.openLoginModal();
    else if (action === "logout") opts.logout();
    else if (action === "intro") { closeChat(); playIntro(); }
  }

  function renderMsg(msg) {
    const row = document.createElement("div");
    row.className = `neo-msg is-${msg.role}`;
    const body = document.createElement("div");
    body.className = "neo-msg-body";
    body.textContent = msg.text;
    row.appendChild(body);
    if (Array.isArray(msg.links) && msg.links.length) {
      const links = document.createElement("div");
      links.className = "neo-msg-links";
      msg.links.forEach((lk) => {
        const a = document.createElement(lk.href ? "a" : "button");
        a.className = "neo-msg-link";
        a.textContent = lk.label;
        if (lk.href) {
          a.href = lk.href;
          if (lk.external) { a.target = "_blank"; a.rel = "noopener noreferrer"; }
        }
        else { a.type = "button"; a.addEventListener("click", () => runAction(lk.action)); }
        links.appendChild(a);
      });
      row.appendChild(links);
    }
    logEl.appendChild(row);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function renderChips(list) {
    chipsEl.innerHTML = "";
    (list || CHAT_CHIPS).forEach((label) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "neo-chip";
      b.textContent = label;
      b.addEventListener("click", () => send(label));
      chipsEl.appendChild(b);
    });
  }

  function pushMsg(msg) {
    history.push(msg);
    saveHistory();
    renderMsg(msg);
  }

  let busy = false;
  async function send(text) {
    const clean = String(text || "").trim().slice(0, 100);
    if (!clean || busy) return;
    busy = true;
    pushMsg({ role: "user", text: clean });
    inputEl.value = "";
    const typing = document.createElement("div");
    typing.className = "neo-msg is-bot is-typing";
    typing.innerHTML = '<div class="neo-msg-body"><i></i><i></i><i></i></div>';
    logEl.appendChild(typing);
    logEl.scrollTop = logEl.scrollHeight;
    let res;
    try { res = await answer(clean); } catch (_) { res = { text: "앗, 잠깐 문제가 생겼어요. 다시 말해줄래요?" }; }
    await new Promise((r) => setTimeout(r, 320));
    typing.remove();
    pushMsg({ role: "bot", text: res.text, links: res.links });
    renderChips(res.chips);
    busy = false;
  }

  function openChat() {
    chat.hidden = false;
    dock.classList.add("chat-open");
    bubble.classList.remove("is-on");
    logEl.scrollTop = logEl.scrollHeight;
    if (window.matchMedia?.("(hover: hover)").matches) inputEl.focus();
  }
  function closeChat() {
    chat.hidden = true;
    dock.classList.remove("chat-open");
  }

  if (!history.length) {
    const now = new Date();
    const theme = safeGet(localStorage, "ne10o8_theme_v1");
    const greeting = theme === "christmas" || (now.getMonth() === 11 && now.getDate() === 24)
      ? "메리 크리스마스! 눈송이가 살짝 내려앉은 NEKO예요. 따뜻하게 둘러봐요! 🎄❄️"
      : now.getHours() < 6 ? "아직 이른 시간이네요. 조용조용 안내할게요. 야옹… 🌙"
      : now.getHours() < 12 ? "좋은 아침이에요! 오늘도 NE10O8을 함께 둘러봐요. ☀️"
      : now.getHours() < 18 ? "안녕하세요! 필요한 자료나 기능이 있으면 물어봐요. 🐾"
      : "좋은 저녁이에요. 편하게 쉬면서 둘러봐요. 🌙";
    history.push({ role: "bot", text: `${greeting} 저는 NE10O8 마스코트 고양이예요.` });
    saveHistory();
  }
  history.forEach(renderMsg);
  renderChips();

  catBtn.addEventListener("click", () => {
    playBell();
    if (chat.hidden) openChat(); else closeChat();
  });
  $(chat, "#neoChatClose").addEventListener("click", closeChat);
  $(chat, "#neoChatForm").addEventListener("submit", (e) => {
    e.preventDefault();
    send(inputEl.value);
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !chat.hidden) closeChat(); });

  /* ---- 상태 변경 시 고양이 말풍선 알림 ---- */
  let previousStatusCode = "";
  window.addEventListener("ne10o8:status", (event) => {
    const nextCode = String(event.detail?.code || "").trim();
    if (previousStatusCode && previousStatusCode !== nextCode && nextCode === "200 OK") {
      bubble.textContent = "돌아오셨어요! 상태가 200 OK로 바뀌었어요. 🐾";
      bubble.classList.add("is-on");
      setTimeout(() => bubble.classList.remove("is-on"), 6000);
      if (!chat.hidden) send("상태가 200 OK로 바뀌었어요!");
    }
    previousStatusCode = nextCode;
  });

  /* ---- 첫 인사 말풍선 (세션당 1회) ---- */
  if (!safeGet(sessionStorage, SS.GREETED)) {
    safeSet(sessionStorage, SS.GREETED, "1");
    introPromise.then(() => {
      setTimeout(() => {
        if (!chat.hidden) return;
        bubble.textContent = "야옹! 눌러봐요";
        bubble.classList.add("is-on");
        setTimeout(() => bubble.classList.remove("is-on"), 4500);
      }, 500);
    });
  }

  /* ---- 이전 페이지에서 재생 중이던 곡 이어서 재생 ---- */
  restorePlayer();
  uiRefresh(getState());

  /* ---- 로그아웃하면 음악 종료 ---- */
  opts.onSessionChange((s) => {
    // authReady 전에는 어드민이 아직 "로그아웃"처럼 보이므로 건드리지 않는다
    if (s.authReady && !s.loggedIn) player.stop();
  });
}
