/* AYS Helper: AI chat and voice assistant, shared by every page (Sergio).
 * ---------------------------------------------------------------------------
 * - A chat bubble on every page. Customers type or SPEAK (microphone button)
 *   and the helper answers on screen AND OUT LOUD. A speaker button in the
 *   chat header turns spoken replies off and on (on by default).
 * - Questions about the store, products, ordering and payment are answered by
 *   Gemini through the same Cloudflare Worker as the AI list matcher
 *   ({"mode": "chat"}), grounded in the store information and the catalogue.
 * - A shopping list typed or spoken in the chat is matched with the list
 *   matcher and offered as "Add to cart" (uses window.AYS_CART on pages with a
 *   cart; on the Our story page it saves the cart and links to the shop).
 * - If the AI can't be reached, simple keyword answers keep the chat useful.
 * Each page loads this file with one line before </body>:
 *   <script src="ays-helper.js" defer></script>
 */
(function () {
  if (window.AYS_HELPER) return;

  var WORKER_URL = 'https://ays-list-matcher.kevinamariam.workers.dev/';  // same Worker as the list matcher
  var WA = '971506382194';
  var PHONE = '+971 4 352 7810';
  var HOURS = 'Sat–Thu: 9:00 AM – 10:00 PM · Fri: 4:00 PM – 10:00 PM';
  var CART_KEY = 'ays-cart-v1';           // same storage key as the shop's cart
  var TIMEOUT_MS = 45000;                  // a shopping list can take two AI steps
  var CHIPS = ['2 boxes of blue pens and 3 notebooks', 'How do I pay?', 'Opening hours', 'Do you do bulk orders?'];
  var GREETING = 'Hi there! 👋 I\'m the AYS Helper. Ask me anything about our products, ordering and payment, or tell me your shopping list and I\'ll add it to your cart. Tap the microphone to talk to me.';

  /* ---------- keyword answers: used only if the AI can't be reached ---------- */
  var INTENTS = [
    { keys: ['where', 'location', 'address', 'located', 'find you', 'directions', 'map'],
      reply: 'We\'re at B-15, Shehar-E-Karachi Restaurant Building, behind Khalid Bin Waleed Street, Bur Dubai. <a href="visit.html">Directions and map →</a>' },
    { keys: ['hour', 'open', 'close', 'timing', 'time', 'when'],
      reply: 'Our store hours: ' + HOURS + '. It\'s worth a quick call before a big pick-up.' },
    { keys: ['pay', 'payment', 'card', 'cash'],
      reply: 'You pay on pick-up or delivery, by cash or card. No card is needed online.' },
    { keys: ['buy online', 'online', 'cart', 'checkout', 'order', 'purchase', 'how do i buy', 'how to buy'],
      reply: 'Add items in the <a href="shop.html">Shop</a>, open the cart and press Checkout. Your order comes to our team on WhatsApp, and you pay on pick-up or delivery.' },
    { keys: ['bulk', 'wholesale', 'quote', 'corporate', 'company', 'large', 'reseller'],
      reply: 'Yes, we do wholesale as well as retail. Request a quote on our <a href="business.html">For business</a> page, or message us on WhatsApp.' },
    { keys: ['school', 'back to school', 'student', 'kids', 'list'],
      reply: 'Try the <a href="index.html#ai-matcher">AI list matcher</a> on our home page: paste or photograph your list and it fills your cart.' },
    { keys: ['print', 'printing', 'business card', 'photocopy'],
      reply: 'We offer printing services. Tell us what you need printed, the quantity and the size, and we\'ll advise you.' },
    { keys: ['delivery', 'deliver', 'ship', 'shipping'],
      reply: 'Pick-up in Bur Dubai is free. Delivery is available, and our team confirms any charge for your area.' },
    { keys: ['price', 'cost', 'how much', 'discount', 'offer'],
      reply: 'Our team confirms prices when they confirm your order, or ask us on WhatsApp.' },
    { keys: ['contact', 'phone', 'call', 'whatsapp', 'email', 'number'],
      reply: 'Call us on ' + PHONE + ' or <a href="https://wa.me/' + WA + '" target="_blank" rel="noopener">message us on WhatsApp</a>.' },
    { keys: ['hi', 'hello', 'hey', 'salam', 'good morning', 'good evening'],
      reply: 'Hello! 👋 Ask me about our products, location, hours, bulk orders or how ordering works.' }
  ];
  var FALLBACK = 'Sorry, my AI is busy right now. Try asking about our <b>location</b>, <b>hours</b>, <b>payment</b> or <b>bulk orders</b>, or <a href="https://wa.me/' + WA + '" target="_blank" rel="noopener">chat with our team on WhatsApp</a>.';
  function keywordAnswer(text) {
    var t = text.toLowerCase(), best = null, score = 0;
    INTENTS.forEach(function (it) {
      var s = 0; it.keys.forEach(function (k) { if (t.indexOf(k) !== -1) s += k.length; });
      if (s > score) { score = s; best = it; }
    });
    return best ? best.reply : FALLBACK;
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- the cart: the page's own cart when there is one ---------- */
  function readStored() { try { return JSON.parse(localStorage.getItem(CART_KEY)) || {}; } catch (e) { return {}; } }
  function cartItems() {
    var c = readStored();
    return Object.keys(c).filter(function (id) { return c[id] > 0; }).map(function (id) { return { id: id, qty: c[id] }; });
  }
  function addToCart(list) {
    if (window.AYS_CART) { window.AYS_CART.add(list); return true; }
    var c = readStored();
    list.forEach(function (x) { c[x.id] = Math.min(999, (c[x.id] || 0) + x.qty); });
    try { localStorage.setItem(CART_KEY, JSON.stringify(c)); } catch (e) {}
    return false;
  }
  function openCart() {
    if (window.AYS_CART) window.AYS_CART.open();
    else location.href = 'shop.html#cart';
  }

  /* ---------- styles (same look as the site) ---------- */
  var css = '' +
    '.aysb-launch{position:fixed;right:22px;bottom:22px;z-index:9999;width:64px;height:64px;border-radius:50%;border:2px solid #222;background:#13AFF0;color:#222;cursor:pointer;box-shadow:4px 4px 0 #222;display:flex;align-items:center;justify-content:center;transition:transform .15s}' +
    '.aysb-launch:hover{transform:translate(-2px,-2px);box-shadow:6px 6px 0 #222}' +
    '.aysb-badge{position:absolute;top:-6px;right:-6px;background:#222;color:#fff;font:700 11px/1 "Open Sans",sans-serif;padding:5px 7px;border-radius:999px}' +
    '.aysb-panel{position:fixed;right:22px;bottom:100px;z-index:9999;width:380px;max-width:calc(100vw - 32px);height:560px;max-height:calc(100vh - 130px);background:#fff;border:2px solid #222;border-radius:20px;box-shadow:8px 8px 0 #222;display:none;flex-direction:column;overflow:hidden;font-family:"Open Sans",system-ui,sans-serif;color:#222}' +
    '.aysb-panel.open{display:flex}' +
    '.aysb-head{background:#066899;color:#fff;padding:16px 18px;display:flex;align-items:center;gap:12px}' +
    '.aysb-av{width:40px;height:40px;border-radius:12px;background:#13AFF0;color:#222;border:2px solid #222;display:flex;align-items:center;justify-content:center;font:800 15px Poppins,sans-serif}' +
    '.aysb-head b{font:700 16px Poppins,sans-serif;display:block}.aysb-head small{font-size:12px;color:#E6F6FD}' +
    '.aysb-spk{margin-left:auto;background:none;border:2px solid rgba(255,255,255,.6);color:#fff;cursor:pointer;height:36px;padding:0 10px;border-radius:999px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;flex:none;font:700 12px "Open Sans",sans-serif}.aysb-spk:hover{background:rgba(255,255,255,.15)}' +
    '.aysb-spk[aria-pressed=false]{opacity:.75}' +
    '.aysb-spk + .aysb-x{margin-left:0 !important}' +
    '.aysb-x{margin-left:auto;background:none;border:0;color:#fff;cursor:pointer;width:44px;height:44px;border-radius:10px}.aysb-x:hover{background:rgba(255,255,255,.15)}' +
    '.aysb-log{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;background:#F4FAFD}' +
    '.aysb-msg{max-width:88%;padding:10px 14px;border-radius:16px;font-size:14.5px;line-height:1.5;border:2px solid #222;white-space:pre-line}' +
    '.aysb-msg a{color:#066899;font-weight:700}' +
    '.aysb-bot{background:#fff;align-self:flex-start;border-bottom-left-radius:4px}' +
    '.aysb-me{background:#13AFF0;align-self:flex-end;border-bottom-right-radius:4px}' +
    '.aysb-typing{display:inline-flex;gap:4px}.aysb-typing i{width:7px;height:7px;border-radius:50%;background:#666;animation:aysb-b 1s infinite}.aysb-typing i:nth-child(2){animation-delay:.15s}.aysb-typing i:nth-child(3){animation-delay:.3s}' +
    '@keyframes aysb-b{0%,80%,100%{opacity:.3;transform:translateY(0)}40%{opacity:1;transform:translateY(-4px)}}' +
    '.aysb-chips{display:flex;flex-wrap:wrap;gap:6px;padding:10px 12px 0;background:#fff;border-top:2px solid #222}' +
    '.aysb-chip{border:2px solid #222;background:#fff;border-radius:999px;padding:6px 12px;font:600 13px "Open Sans",sans-serif;cursor:pointer;color:#222}.aysb-chip:hover{background:#E8F5FB}' +
    '.aysb-form{display:flex;gap:8px;padding:12px;background:#fff}' +
    '.aysb-form input{flex:1;min-width:0;min-height:44px;border:2px solid #222;border-radius:12px;padding:0 12px;font:15px "Open Sans",sans-serif}' +
    '.aysb-send{min-width:56px;min-height:44px;border:2px solid #222;border-radius:12px;background:#222;color:#fff;cursor:pointer;font:700 14px "Open Sans",sans-serif}' +
    '.aysb-mic{min-width:46px;min-height:44px;border:2px solid #222;border-radius:12px;background:#fff;color:#222;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}' +
    '.aysb-mic:hover{background:#E8F5FB}' +
    '.aysb-mic.on{background:#D6453D;color:#fff;animation:aysb-pulse 1.2s infinite}' +
    '@keyframes aysb-pulse{0%,100%{box-shadow:0 0 0 0 rgba(214,69,61,.5)}50%{box-shadow:0 0 0 6px rgba(214,69,61,0)}}' +
    '.aysb-list{margin:8px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px;font-size:13.5px;white-space:normal}' +
    '.aysb-list li{display:flex;gap:8px;align-items:flex-start}' +
    '.aysb-q{flex:none;font-weight:700;min-width:30px}' +
    '.aysb-tag{display:inline-block;font-size:11px;font-weight:700;border:1.5px solid #222;border-radius:999px;padding:0 6px;margin-left:4px;background:#FFF4C2}' +
    '.aysb-miss{margin:8px 0 0;font-size:13px;color:#555;white-space:normal}' +
    '.aysb-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;white-space:normal}' +
    '.aysb-btn{min-height:40px;padding:8px 14px;border:2px solid #222;border-radius:999px;background:#13AFF0;color:#222;font:700 13px "Open Sans",sans-serif;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}' +
    '.aysb-btn.ghost{background:#fff}' +
    '.aysb-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}' +
    '@media (prefers-reduced-motion:reduce){.aysb-mic.on,.aysb-typing i{animation:none}}';

  function build() {
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

    var chatIcon = '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>';
    var micIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg>';

    var launch = document.createElement('button');
    launch.className = 'aysb-launch'; launch.type = 'button';
    launch.setAttribute('aria-label', 'Open chat with AYS Helper'); launch.setAttribute('aria-expanded', 'false');
    launch.innerHTML = chatIcon + '<span class="aysb-badge">Ask</span>';

    var panel = document.createElement('section');
    panel.className = 'aysb-panel'; panel.setAttribute('aria-label', 'AYS Helper chat');
    panel.innerHTML =
      '<div class="aysb-head"><div class="aysb-av" aria-hidden="true">AY</div><div><b>AYS Helper</b><small>Type or talk to me</small></div>' +
      (window.speechSynthesis ? '<button class="aysb-spk" type="button" aria-pressed="true"></button>' : '') +
      '<button class="aysb-x" type="button" aria-label="Close chat"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>' +
      '<div class="aysb-log" role="log" aria-live="polite"></div>' +
      '<div class="aysb-chips"></div>' +
      '<form class="aysb-form"><label class="aysb-sr" for="aysb-in">Type your question or shopping list</label><input id="aysb-in" autocomplete="off" placeholder="Ask a question or type your list…">' +
      '<button type="submit" class="aysb-send" aria-label="Send">Send</button></form>';
    document.body.appendChild(panel); document.body.appendChild(launch);

    var log = panel.querySelector('.aysb-log'), input = panel.querySelector('input'), form = panel.querySelector('form'), send = panel.querySelector('.aysb-send');
    var history = [];       // conversation sent to the AI
    var busy = false;

    function add(html, who) {
      var m = document.createElement('div'); m.className = 'aysb-msg ' + (who === 'me' ? 'aysb-me' : 'aysb-bot');
      if (who === 'me') m.textContent = html; else m.innerHTML = html;
      log.appendChild(m); log.scrollTop = log.scrollHeight; return m;
    }
    function typing() { return add('<span class="aysb-typing" aria-label="typing"><i></i><i></i><i></i></span>', 'bot'); }

    /* ---------- voice: speak to the helper, hear the answer ---------- */
    // Spoken replies: on by default; the speaker button in the header switches them off.
    var voiceOn = true;
    try { voiceOn = localStorage.getItem('ays-voice') !== 'off'; } catch (e) {}
    function pickVoice(lang) {
      var list = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
      var base = String(lang).slice(0, 2).toLowerCase();
      var same = list.filter(function (v) { return String(v.lang).toLowerCase().indexOf(base) === 0; });
      // Prefer the more natural-sounding voices browsers offer (Edge "Natural", Chrome "Google").
      return same.filter(function (v) { return /natural|neural|google|online/i.test(v.name); })[0] || same[0] || null;
    }
    function say(text) {
      if (!voiceOn || !window.speechSynthesis || !text) return;
      try {
        speechSynthesis.cancel();
        var clean = String(text).replace(/[\u{1F300}-\u{1FAFF}☀-➿]/gu, '').replace(/\s+/g, ' ').trim();
        var u = new SpeechSynthesisUtterance(clean);
        u.lang = /[؀-ۿ]/.test(clean) ? 'ar' : (navigator.language || 'en-US');
        var v = pickVoice(u.lang); if (v) u.voice = v;
        u.rate = 1.02;
        speechSynthesis.speak(u);
      } catch (e) {}
    }
    if (window.speechSynthesis && speechSynthesis.getVoices) speechSynthesis.getVoices(); // starts loading the voice list
    var spk = panel.querySelector('.aysb-spk');
    function showSpk() {
      if (!spk) return;
      spk.setAttribute('aria-pressed', String(voiceOn));
      spk.setAttribute('aria-label', voiceOn ? 'Spoken replies on. Turn off' : 'Spoken replies off. Turn on');
      spk.innerHTML = (voiceOn
        ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>Voice on'
        : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>Voice off');
    }
    if (spk) {
      showSpk();
      spk.addEventListener('click', function () {
        voiceOn = !voiceOn; showSpk();
        try { localStorage.setItem('ays-voice', voiceOn ? 'on' : 'off'); } catch (e) {}
        if (!voiceOn) speechSynthesis.cancel(); else say('Voice replies are on.');
      });
    }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      var mic = document.createElement('button');
      mic.type = 'button'; mic.className = 'aysb-mic';
      mic.setAttribute('aria-label', 'Speak to the AYS Helper'); mic.title = 'Speak to the AYS Helper';
      mic.innerHTML = micIcon;
      form.insertBefore(mic, send);
      var rec = null, listening = false;
      var stopUi = function () { listening = false; mic.classList.remove('on'); mic.setAttribute('aria-label', 'Speak to the AYS Helper'); input.placeholder = 'Ask a question or type your list…'; };
      mic.addEventListener('click', function () {
        if (window.speechSynthesis) speechSynthesis.cancel();
        if (listening && rec) { rec.stop(); return; }
        if (busy) return;
        rec = new SR();
        rec.lang = navigator.language || 'en-US';
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        var finalText = '';
        rec.onresult = function (e) {
          var t = '';
          for (var i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) finalText = t; }
          input.value = t;
        };
        rec.onerror = function (e) {
          stopUi();
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') add('Your browser blocked the microphone. Allow microphone access for this site, or just type your question.', 'bot');
          else if (e.error === 'no-speech') add('I didn\'t hear anything. Tap the microphone and try again, or type your question.', 'bot');
          else if (e.error === 'audio-capture') add('No microphone was found. You can type your question instead.', 'bot');
          else if (e.error !== 'aborted') add('Voice input isn\'t working right now. Please type your question.', 'bot');
        };
        rec.onend = function () {
          var text = (finalText || input.value).trim();
          stopUi();
          if (text) { input.value = ''; ask(text); }
        };
        try { rec.start(); listening = true; mic.classList.add('on'); mic.setAttribute('aria-label', 'Stop listening'); input.value = ''; input.placeholder = 'Listening… speak now'; }
        catch (err) { stopUi(); }
      });
    }

    /* ---------- talking to the AI ---------- */
    function callWorker() {
      var ctrl = window.AbortController ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT_MS);
      return fetch(WORKER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'chat', messages: history, cart: cartItems() }),
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        return r.json().then(function (d) { if (!r.ok || d.error) throw new Error(d.error || ('HTTP ' + r.status)); return d; });
      }).finally(function () { clearTimeout(timer); });
    }

    function renderMatch(bubble, d) {
      var m = d.match, items = m.items || [];
      var found = items.filter(function (it) { return it.product; });
      var missing = items.filter(function (it) { return !it.product; });
      var html = '<div>' + esc(d.reply) + '</div>';
      if (found.length) {
        html += '<ul class="aysb-list">' + found.map(function (it) {
          return '<li><span class="aysb-q">' + it.qty + ' ×</span><span>' + esc(it.product.name) +
            (it.match_type === 'substitute' ? '<span class="aysb-tag">swap</span>' : '') +
            (it.match_type === 'substitute' && it.note ? '<br><small style="color:#555">' + esc(it.note) + '</small>' : '') + '</span></li>';
        }).join('') + '</ul>';
        html += '<p class="aysb-miss">' + (m.unpriced ? 'Our team confirms prices with your order.' : 'Estimated total: ' + esc(m.currency || 'AED') + ' ' + Number(m.total || 0).toFixed(2)) + '</p>';
      }
      if (missing.length) html += '<p class="aysb-miss">Not found online: ' + missing.map(function (it) { return esc(it.requested); }).join(', ') + '. Ask us on <a href="https://wa.me/' + WA + '" target="_blank" rel="noopener">WhatsApp</a>.</p>';
      if (found.length) html += '<div class="aysb-acts"><button type="button" class="aysb-btn" data-a="add">Add ' + found.length + ' item' + (found.length > 1 ? 's' : '') + ' to cart</button><button type="button" class="aysb-btn ghost" data-a="no">No thanks</button></div>';
      bubble.innerHTML = html;

      var acts = bubble.querySelector('.aysb-acts');
      if (!acts) return;
      acts.addEventListener('click', function (e) {
        var a = e.target.getAttribute && e.target.getAttribute('data-a');
        if (a === 'add') {
          var onPage = addToCart(found.map(function (it) { return { id: it.product.id, qty: it.qty }; }));
          history.push({ role: 'assistant', text: '(The customer added these items to the cart.)' });
          acts.innerHTML = '<span style="font-weight:700;align-self:center">Added ✓</span>' +
            '<button type="button" class="aysb-btn" data-a="cart">' + (onPage ? 'View cart & checkout' : 'Go to cart in the shop') + '</button>';
        } else if (a === 'no') {
          history.push({ role: 'assistant', text: '(The customer chose not to add these items.)' });
          acts.innerHTML = '<span style="color:#555;align-self:center">OK, nothing added.</span>';
        } else if (a === 'cart') openCart();
      });
    }

    function render(bubble, d) {
      if (d.match && d.match.items && d.match.items.length) { renderMatch(bubble, d); return; }
      bubble.innerHTML = '<div>' + esc(d.reply) + '</div>';
      if (d.intent === 'open_cart' || d.intent === 'checkout') {
        var b = document.createElement('div'); b.className = 'aysb-acts';
        b.innerHTML = '<button type="button" class="aysb-btn" data-a="cart">' + (d.intent === 'checkout' ? 'Open cart to check out' : 'Open my cart') + '</button>';
        b.firstChild.addEventListener('click', openCart);
        bubble.appendChild(b);
      }
    }

    function ask(q) {
      q = String(q || '').trim();
      if (!q || busy) return;
      busy = true;
      add(q, 'me');
      history.push({ role: 'user', text: q });
      var bubble = typing();
      callWorker().then(function (d) {
        var found = d.match && d.match.items ? d.match.items.filter(function (it) { return it.product; }).length : 0;
        history.push({ role: 'assistant', text: d.reply + (found ? ' [Offered ' + found + ' items to add to the cart]' : '') });
        render(bubble, d);
        say(d.reply + (found ? ' Tap Add to cart to confirm.' : ''));
      }).catch(function (err) {
        if (window.console) console.warn('AYS Helper: AI unavailable, using keyword answers.', err && err.message);
        history.pop();
        bubble.innerHTML = keywordAnswer(q);
        say(bubble.textContent);
      }).then(function () { busy = false; log.scrollTop = log.scrollHeight; });
    }

    var chips = panel.querySelector('.aysb-chips');
    CHIPS.forEach(function (c) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'aysb-chip'; b.textContent = c;
      b.addEventListener('click', function () { ask(c); }); chips.appendChild(b);
    });

    var greeted = false;
    function toggle(open) {
      panel.classList.toggle('open', open); launch.setAttribute('aria-expanded', String(open));
      if (open) {
        if (!greeted) { greeted = true; add(esc(GREETING), 'bot'); say(GREETING); }
        setTimeout(function () { input.focus(); }, 50);
      } else if (window.speechSynthesis) speechSynthesis.cancel();
    }
    launch.addEventListener('click', function () { toggle(!panel.classList.contains('open')); });
    panel.querySelector('.aysb-x').addEventListener('click', function () { toggle(false); launch.focus(); });
    input.addEventListener('keydown', function () { if (window.speechSynthesis) speechSynthesis.cancel(); });
    form.addEventListener('submit', function (e) { e.preventDefault(); var q = input.value; input.value = ''; ask(q); });
    panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') { toggle(false); launch.focus(); } });
    document.querySelectorAll('[data-open-chat]').forEach(function (el) { el.addEventListener('click', function (e) { e.preventDefault(); toggle(true); }); });

    window.AYS_HELPER = { open: function () { toggle(true); }, ask: function (q) { toggle(true); ask(q); } };

    // shop.html#cart (from the Our story page) opens the cart once the shop has loaded it.
    if (location.hash === '#cart') {
      var tries = 0, t = setInterval(function () {
        if (window.AYS_CART) { clearInterval(t); window.AYS_CART.open(); }
        else if (++tries > 40) clearInterval(t);
      }, 150);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
