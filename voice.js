/* "Hey Logistics": talk to the app and it talks back. Free: uses the speech-to-text and voices built into the browser
   (no AI service, no account, nothing on our server). Chrome and Edge send the audio to the browser maker to turn it into text.
   Tap Speak and ask, with or without "Hey Logistics". Hands-free keeps listening for "Hey Logistics" while the app is on screen;
   it is off until someone turns it on, and turns itself off after 5 quiet minutes or when the app is hidden. */
(function () {
  "use strict";
  const A = window.App, { $, S, toast } = A, SR = window.SpeechRecognition || window.webkitSpeechRecognition, TTS = window.speechSynthesis;
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const NAME = "Logistics", WAKE = /^(?:.*?\b(?:hey|hay|hi|hello|ok|okay|yo|play|pay|they|hate|a)[\s,.!]+(?:the\s+)?|\s*)logistics?\b[\s,.!?:-]*/i, QUIET = 5 * 60000, OPEN = 9000;
  const V = { rec: null, hands: false, talking: false, heard: 0, openTill: 0, quietAt: 0, run: 0, said: "" };
  const get = (k, d) => { try { const v = localStorage.getItem("cfmotoVoice_" + k); return v === null ? d : v === "1"; } catch { return d; } }, put = (k, v) => { try { localStorage.setItem("cfmotoVoice_" + k, v ? "1" : "0"); } catch { /* fine */ } };
  let talkBack = get("talk", true);

  const first = () => (/team|arcbest|cfmoto/i.test(S.name) ? "" : S.name.split(/\s+/)[0]), hi = () => { const h = new Date().getHours(); return `Good ${h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"}`; };
  const who = () => (first() ? `, ${first()}` : ""), pick = (a) => a[Math.floor(Math.random() * a.length)];
  const strip = (q) => String(q || "").replace(WAKE, "").trim();

  /* the small talk it knows; anything else goes to the question reader */
  function chat(raw) {
    const woke = WAKE.test(raw), q = strip(raw).toLowerCase().replace(/[^a-z' ]/g, "").replace(/\s+/g, " ").trim();
    if (!q) return woke ? { say: `${hi()}${who()}. What do you need?`, more: true } : null;
    if (/^(hi|hello|hey|good (morning|afternoon|evening)|howdy)( there)?( logistics)?$/.test(q)) return { say: `${hi()}${who()}. Ask me about any unit, order, dealer or load.`, more: true };
    if (/^(ok |okay )?(thanks|thank you|thx|appreciate it)\b/.test(q)) return { say: pick([`Anytime${who()}.`, `You bet${who()}.`, `Happy to help${who()}.`]) };
    if (/^(how are you|hows it going|how is it going)\b/.test(q)) return { say: "Running on schedule. What can I look up for you?", more: true };
    if (/^(who are you|whats your name|what is your name|what are you)\b/.test(q)) return { say: `I'm ${NAME}. I look up units, orders, dealers and loads at Logistics Warehouse in Fort Smith.` };
    if (/^(what can (you|i) (do|ask)|help)\b/.test(q)) return { say: "Ask me what's on hand, what's on order, what shipped, what's arriving, or the history of any serial number.", more: true };
    if (/\bjoke\b/.test(q)) return { say: pick(["I'd tell you a warehouse joke, but the delivery has to be right.", "Why did the pallet get promoted? It was outstanding under pressure.", "I had a joke about freight, but it's still in transit."]) };
    if (/^(bye|goodbye|good night|good bye|stop|stop listening|thats all|that is all|never ?mind|cancel)\b/.test(q)) return { say: pick([`Talk soon${who()}.`, `All right${who()}. I'll be here.`]), stop: true };
    return null;
  }

  /* an answer the way a person would say it */
  const speakable = (s) => String(s || "").replace(/Z10-4( \(4 door\))?/g, "Z ten four").replace(/\bZ10( \(2 door\))?/g, "Z ten two door").replace(/U10 Highland XL Pro( \(4 door\))?/g, "U ten XL").replace(/U10 Highland Pro( \(2 door\))?/g, "U ten two door").replace(/\bU10\b/g, "U ten")
    .replace(/\bTT Kanati\b/g, "Kanati camo").replace(/&/g, "and").replace(/\bLLC\.?/g, "").replace(/\blb\b/g, "pounds").replace(/(\d),(\d{3})/g, "$1$2").replace(/\s+/g, " ").trim();
  function spoken(a) {
    if (!a) return ""; if (a.chat) return a.say; if (a.none) return pick(["Sorry, I didn't catch that one. Try a model, a dealer or a load number.", "I didn't get that one. Can you say it another way?"]);
    const word = /^[A-Za-z]+( [a-z]+)?$/.test(a.big), t = a.no && /^(No |Nothing )/.test(a.say) ? a.say : a.intent === "upcoming" ? a.say[0].toUpperCase() + a.say.slice(1) : `${a.big}${word ? "." : ""} ${a.say}`;
    const next = a.story || !a.more ? "" : a.more.split(/(?<=[.!?])\s+/)[0]; return speakable(`${t} ${next}`);
  }
  function voice() { const l = TTS.getVoices().filter((v) => /^en[-_]US/i.test(v.lang)); return l.find((v) => /natural|premium|enhanced/i.test(v.name)) || l.find((v) => /google us|samantha|aria|jenny|zira/i.test(v.name)) || l.find((v) => v.localService) || l[0] || null; }
  function say(text, then) {
    const done = () => { if (!V.talking && then === undefined) return; V.talking = false; clearTimeout(V.cap); if (then) { const f = then; then = undefined; f(); } };
    if (!TTS || !talkBack || !text) { if (then) then(); return; }
    V.talking = true; halt(); TTS.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = "en-US"; u.rate = 1.03; const v = voice(); if (v) u.voice = v;
    u.onend = u.onerror = done; V.cap = setTimeout(done, 3000 + text.length * 110);     // some browsers never report the end
    bar("talk", text); TTS.speak(u);
  }

  /* ---------- the listening bar ---------- */
  function bar(kind, text) {
    const b = $("voiceBar"); b.hidden = !kind; if (!kind) return; b.dataset.k = kind;
    $("vbTitle").textContent = { listen: "Listening", wait: `Say "Hey ${NAME}"`, talk: NAME }[kind]; $("vbText").textContent = text || (kind === "listen" ? 'Try "How many U10 in blue do we have?"' : kind === "wait" ? "Hands-free is on" : "");
    $("vbStop").textContent = kind === "talk" ? "Quiet" : kind === "wait" ? "Turn off" : "Cancel";
  }
  function halt() { const r = V.rec; V.rec = null; V.run++; if (r) { r.onend = r.onresult = r.onerror = null; try { r.abort(); } catch { /* already stopped */ } } document.querySelectorAll("[data-mic]").forEach((b) => b.classList.remove("on")); }
  function off(quiet) { V.hands = false; halt(); clearTimeout(V.cap); if (TTS) TTS.cancel(); V.talking = false; bar(null); paint(); if (quiet) toast(quiet); }

  async function heard(text) {
    halt(); V.quietAt = Date.now(); bar("listen", text); const c = chat(text), r = c ? { a: { ...c, chat: true } } : { a: await window.Hub.ask(strip(text), null) };
    if (c && !c.stop) $("vbText").textContent = c.say;
    const after = () => { if (c && c.stop) return off(); if (c && c.more && !V.hands) return listen(true); if (V.hands) { V.openTill = Date.now() + OPEN; return wait(); } bar(null); };
    say(spoken(r.a), after);
  }
  const TROUBLE = { "not-allowed": "Allow the microphone for this site, then tap Speak again.", "service-not-allowed": "This browser won't let the app listen. Open it in Chrome or Safari, not from the home screen icon.", "audio-capture": "No microphone was found on this device.", network: "Speech needs an internet connection. Try again in a moment." };

  /* one question */
  function listen(again) {
    halt(); if (TTS && !again) { TTS.cancel(); if (talkBack) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; TTS.speak(u); } }   // iPhones only allow talking back after a tap
    const r = new SR(), run = V.run; let last = "", fin = false; r.lang = "en-US"; r.interimResults = true; r.maxAlternatives = 1; V.rec = r;
    r.onstart = () => { if (run === V.run) { bar("listen"); document.querySelectorAll("[data-mic]").forEach((b) => b.classList.add("on")); } };
    r.onresult = (e) => { last = Array.from(e.results).map((x) => x[0].transcript).join(" ").trim(); $("vbText").textContent = last; if (e.results[e.results.length - 1].isFinal) { fin = true; heard(last); } };
    r.onerror = (e) => { if (TROUBLE[e.error]) { off(TROUBLE[e.error]); fin = true; } };
    r.onend = () => { if (fin || run !== V.run) return; if (last) return heard(last); halt(); if (V.hands) return wait(); bar(null); if (!again) toast("I didn't hear anything. Tap Speak and try again."); };
    try { r.start(); } catch { off("The microphone is busy. Try again."); }
  }

  /* hands-free: listens in a loop, answers only what starts with "Hey Logistics" (or comes right after an answer) */
  function wait() {
    if (!V.hands) return; halt(); if (Date.now() - V.quietAt > QUIET) return off("Hands-free turned off after 5 quiet minutes.");
    const r = new SR(), run = V.run, t0 = Date.now(); r.lang = "en-US"; r.interimResults = true; r.continuous = true; V.rec = r; let take = false; bar("wait", Date.now() < V.openTill ? "Go ahead with another question, or say it later" : "");
    r.onresult = (e) => { const x = e.results[e.results.length - 1], s = x[0].transcript.trim(), woke = WAKE.test(s); if (woke && !x.isFinal) bar("listen", strip(s) || " "); if (!x.isFinal || take) return; if (woke || Date.now() < V.openTill) { take = true; V.openTill = 0; heard(woke ? s : s); } else bar("wait"); };
    r.onerror = (e) => { if (TROUBLE[e.error] && e.error !== "network") { take = true; off(TROUBLE[e.error]); } };
    r.onend = () => { if (take || run !== V.run) return; setTimeout(() => { if (run === V.run && V.hands) wait(); }, Date.now() - t0 < 1000 ? 1500 : 200); };   // browsers stop listening every so often
    try { r.start(); } catch { off("The microphone is busy. Try again."); }
  }

  function paint() { $("vTalk").textContent = `Talk back: ${talkBack ? "on" : "off"}`; $("vTalk").setAttribute("aria-pressed", String(talkBack)); $("vHands").textContent = `Hands-free: ${V.hands ? "on" : "off"}`; $("vHands").setAttribute("aria-pressed", String(V.hands)); }
  const can = !!SR; $("voiceOpts").hidden = !can; $("vHands").hidden = !can || IOS; $("vTalk").hidden = !TTS;
  document.querySelectorAll("[data-mic]").forEach((b) => { b.hidden = !can; b.onclick = () => (V.rec && !V.hands ? off() : listen()); });
  $("vTalk").onclick = () => { talkBack = !talkBack; put("talk", talkBack); if (!talkBack && TTS) TTS.cancel(); paint(); };
  $("vHands").onclick = () => { if (V.hands) return off(); A.openModal("Hands-free", `<p>The app will keep listening for <strong>"Hey ${NAME}"</strong> while it's on this screen, then answer out loud.</p><p>While it's on, your browser's speech service hears whatever is said near this device. It turns off after 5 quiet minutes, or when you leave the app.</p>`, [{ label: "Not now" }, { label: "Turn it on", cls: "primary", onClick: () => { A.closeModal(); V.hands = true; V.quietAt = Date.now(); paint(); say(`Hands-free is on. Just say, Hey ${NAME}.`, wait); } }]); };
  $("vbStop").onclick = () => { if (V.talking && V.hands) { clearTimeout(V.cap); V.talking = false; TTS.cancel(); return wait(); } off(); };
  document.addEventListener("visibilitychange", () => { if (document.hidden && (V.rec || V.hands || V.talking)) off(); });
  $("logoutBtn").addEventListener("click", () => off());
  if (TTS) TTS.getVoices(); paint();
  window.Voice = { chat, strip, spoken, off };
})();
