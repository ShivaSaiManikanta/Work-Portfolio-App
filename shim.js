/* Replaces google.script.run with fetch calls to your Apps Script web app, behind a PIN screen. */
var APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycby4-DPAkPWJ-WBtYWEWaqt3KGJ_jG_-EAXeeDN77H9RZAf0stDiruhpHS8KPArpPmXhsg/exec'; // ends in /exec

(function () {
  var KEY = 'wp_pin', pinPromise = null, memPin = '';
  var LOCK_AFTER_SECONDS = 0; // ask for the PIN again if the app was away longer than this (0 = every time)

  try { localStorage.removeItem(KEY); } catch (e) {} // wipe any PIN saved by the older version
  function getPin() { return memPin; }       // kept in memory only, never saved on the phone
  function setPin(p) { memPin = p; }
  function clearPin() { memPin = ''; }

  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && (Date.now() - hiddenAt) / 1000 > LOCK_AFTER_SECONDS && memPin) {
      clearPin();
      askPin('Enter your PIN to continue');
    }
    hiddenAt = 0;
  });

  function askPin(msg) {
    if (pinPromise) return pinPromise;
    pinPromise = new Promise(function (resolve) {
      var o = document.createElement('div');
      o.style.cssText = 'position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:24px;background:rgba(242,242,247,.92);-webkit-backdrop-filter:blur(30px);backdrop-filter:blur(30px);font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,sans-serif;color:#000';
      if (matchMedia('(prefers-color-scheme:dark)').matches || document.documentElement.dataset.theme === 'dark') o.style.cssText += ';background:rgba(0,0,0,.92);color:#fff';
      o.innerHTML = '<div style="width:min(320px,100%);text-align:center"><div style="font-size:1.7rem;font-weight:700;letter-spacing:-.03em;margin-bottom:6px">Work Portfolio</div>' +
        '<div id="pm" style="color:#8e8e93;margin-bottom:18px;min-height:1.4em"></div>' +
        '<input id="pi" type="password" inputmode="numeric" autocomplete="current-password" placeholder="Enter PIN" style="width:100%;font-size:1.4rem;text-align:center;letter-spacing:.3em;padding:14px;border-radius:16px;border:1px solid rgba(120,120,128,.3);background:rgba(120,120,128,.14);color:inherit;box-sizing:border-box">' +
        '<button id="pb" style="margin-top:14px;width:100%;font-size:1.05rem;font-weight:600;padding:14px;border:0;border-radius:980px;background:#007aff;color:#fff;cursor:pointer">Unlock</button></div>';
      document.body.appendChild(o);
      var i = o.querySelector('#pi'), m = o.querySelector('#pm');
      m.textContent = msg || 'Enter your PIN to continue';
      function go() { var v = i.value.trim(); if (!v) return; setPin(v); o.remove(); pinPromise = null; resolve(v); }
      o.querySelector('#pb').onclick = go;
      i.onkeydown = function (e) { if (e.key === 'Enter') go(); };
      setTimeout(function () { i.focus(); }, 50);
    });
    return pinPromise;
  }

  function call(fn, args, retry) {
    var pin = getPin();
    var p = pin ? Promise.resolve(pin) : askPin();
    return p.then(function (pin) {
      return fetch(APPS_SCRIPT_URL, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ pin: pin, fn: fn, args: args })
      }).then(function (r) { return r.json(); }, function () {
        throw new Error('Can\'t reach your sheet. Check your connection.');
      });
    }).then(function (res) {
      if (res.ok) return res.data;
      if (res.error === 'Wrong PIN' && retry !== false) {
        clearPin();
        return askPin('Wrong PIN. Try again.').then(function () { return call(fn, args, true); });
      }
      throw new Error(res.error);
    });
  }

  function make(ok, bad) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (f) { return make(f, bad); };
        if (name === 'withFailureHandler') return function (f) { return make(ok, f); };
        return function () {
          var args = [].slice.call(arguments);
          call(name, args).then(function (d) { if (ok) ok(d); }, function (e) { if (bad) bad(e); else console.error(e); });
        };
      }
    });
  }
  window.google = { script: { run: make(null, null) } };

  if ('serviceWorker' in navigator) addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
})();
