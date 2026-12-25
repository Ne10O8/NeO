// NE10O8 끊김 없는 재생 — 노래가 나오는 중에 다른 탭으로 가면, 지금 페이지(=오디오)를 뒤에 살려 두고
// 다음 페이지를 화면 전체 프레임으로 띄웁니다. 각 페이지는 프레임 안에서 평소처럼 따로 실행됩니다.
// 노래가 나오지 않을 때는 아무것도 바꾸지 않고, 프레임이 실패하면 기존 방식(새로 불러오기)으로 이동합니다.
const FRAME_ID = "neoFrame";
let mounted = false;

function pageUrl(anchor) {
  const url = new URL(anchor.href, location.href);
  const dir = location.pathname.replace(/[^/]*$/, "");
  if (url.origin !== location.origin || !url.pathname.startsWith(dir)) return null;
  const rest = url.pathname.slice(dir.length);
  if (rest !== "" && !/^[^/]+\.html$/.test(rest)) return null;
  if (url.hash && url.pathname === location.pathname && url.search === location.search) return null;
  return url.href;
}

function onLinkClick(go) {
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.("a[href]");
    if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
    const url = pageUrl(a);
    if (url && go(url)) e.preventDefault();
  });
}

/** 프레임 안 페이지라면 바깥(재생 담당) 창을 돌려줍니다. */
export function getHost() {
  try {
    if (window.parent !== window && window.frameElement?.id === FRAME_ID) return window.parent.__neoHost || null;
  } catch (_) {}
  return null;
}

export function mountKeeper({ player, onKept }) {
  if (mounted) return;
  mounted = true;

  const host = getHost();
  if (host) { onLinkClick((url) => { host.go(url); return true; }); return; }
  if (!window.__neoHost) return;

  let frame = null;
  let kept = false;

  const fallback = (url) => { location.assign(url); };

  function syncFromFrame() {
    const win = frame.contentWindow;
    history.replaceState({ neoKept: true }, "", win.location.href);
    if (win.document.title) document.title = win.document.title;
    win.focus();
  }

  function keep(url) {
    frame = document.createElement("iframe");
    frame.id = FRAME_ID;
    frame.title = "NE10O8";
    frame.allow = "autoplay; geolocation; clipboard-write; fullscreen";
    frame.style.cssText = "position:fixed;border:0;z-index:2147483000;visibility:hidden;" +
      "top:env(safe-area-inset-top);left:env(safe-area-inset-left);" +
      "width:calc(100% - env(safe-area-inset-left) - env(safe-area-inset-right));" +
      "height:calc(100% - env(safe-area-inset-top) - env(safe-area-inset-bottom));";
    const timer = setTimeout(() => fallback(url), 12000);
    frame.addEventListener("load", () => {
      clearTimeout(timer);
      try {
        if (!frame.contentDocument?.body?.childElementCount) throw new Error("empty frame");
        if (!kept) {
          kept = true;
          window.__neoHost.kept = true;
          history.pushState({ neoKept: true }, "", url);
          const style = document.createElement("style");
          style.textContent = "html,body{overflow:hidden!important}body>*:not(#" + FRAME_ID + "){display:none!important}";
          document.head.appendChild(style);
          frame.style.visibility = "visible";
          onKept?.(); // 뒤에 남은 페이지의 실시간 연결을 끊음
        }
        syncFromFrame();
      } catch (err) {
        console.warn("끊김 없는 이동 실패, 기존 방식으로 이동:", err);
        fallback(url);
      }
    });
    frame.src = url;
    document.body.appendChild(frame);
  }

  function go(url) {
    if (!kept) {
      if (frame) return true;                       // 첫 이동을 불러오는 중
      if (!player.getState().playing) return false; // 노래가 없으면 기존 방식
      try { keep(url); } catch (_) { frame?.remove(); frame = null; return false; }
      return true;
    }
    history.pushState({ neoKept: true }, "", url);
    frame.contentWindow.location.replace(url);
    return true;
  }

  window.__neoHost.go = go;
  onLinkClick(go);
  window.addEventListener("popstate", () => {
    if (kept) frame.contentWindow.location.replace(location.href);
  });
}
