/* Install StudyFlow as an app: registers the service worker and shows a small "Install app" button. */
(function () {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function () {});
    });
  }

  var standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (standalone) return;

  function dismissed() {
    try { return localStorage.getItem("sf_install_dismissed") === "1"; } catch (e) { return false; }
  }
  function remember() {
    try { localStorage.setItem("sf_install_dismissed", "1"); } catch (e) {}
  }

  function showPill(text, onClick) {
    if (dismissed() || document.getElementById("sf-install")) return;
    var pill = document.createElement("div");
    pill.id = "sf-install";
    pill.setAttribute("role", "dialog");
    pill.style.cssText =
      "position:fixed;right:16px;bottom:84px;z-index:9999;display:flex;align-items:center;gap:10px;" +
      "max-width:calc(100vw - 32px);padding:10px 12px 10px 14px;border-radius:14px;" +
      "background:linear-gradient(135deg,#6d7cff,#8b5cf6);color:#fff;font:600 13px/1.3 system-ui,sans-serif;" +
      "box-shadow:0 10px 30px rgba(0,0,0,.35)";
    var label = document.createElement(onClick ? "button" : "span");
    label.textContent = text;
    label.style.cssText = "background:none;border:0;color:inherit;font:inherit;cursor:pointer;text-align:left";
    if (onClick) label.addEventListener("click", onClick);
    var close = document.createElement("button");
    close.setAttribute("aria-label", "Close");
    close.textContent = "✕";
    close.style.cssText = "background:rgba(255,255,255,.2);border:0;color:#fff;border-radius:8px;width:26px;height:26px;cursor:pointer";
    close.addEventListener("click", function () { remember(); pill.remove(); });
    pill.appendChild(label);
    pill.appendChild(close);
    document.body.appendChild(pill);
  }

  // Chrome, Edge, Android: the browser's own install prompt.
  var deferred = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferred = e;
    showPill("⬇ Install StudyFlow app", function () {
      var pill = document.getElementById("sf-install");
      if (pill) pill.remove();
      deferred.prompt();
      deferred.userChoice.finally(function () { deferred = null; });
    });
  });
  window.addEventListener("appinstalled", function () {
    remember();
    var pill = document.getElementById("sf-install");
    if (pill) pill.remove();
  });

  // iPhone and iPad (Safari has no install prompt): a one-time tip.
  var ua = navigator.userAgent || "";
  var isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isIOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) {
    window.addEventListener("load", function () {
      setTimeout(function () { showPill("Install: tap Share ⬆ then “Add to Home Screen”", null); }, 4000);
    });
  }
})();
