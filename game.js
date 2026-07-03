// נסיך הסביח — לוגיקת המשחק

const SAVE_KEY = "sabich-save-v1";
const PRICE = 22;
const FINAL_DAY = 9;
const CUSTOMERS_PER_DAY = 5;

let state = null;
let prep = null; // מצב מיני-המשחק הנוכחי

// ---------- עזרים ----------

const $ = (id) => document.getElementById(id);

function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.add("hidden"));
  $(id).classList.remove("hidden");
  window.scrollTo(0, 0);
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function chapterForDay(day) {
  return clamp(Math.ceil(day / 2), 1, 5);
}

function tierOf(rel) {
  let t = TIERS[0];
  for (const tier of TIERS) if (rel >= tier.min) t = tier;
  return t;
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (e) { /* אחסון חסום — ממשיכים בלי שמירה */ }
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

// ---------- מצב התחלתי ----------

function freshState() {
  const rel = {};
  const greetIdx = {};
  for (const id of Object.keys(CUSTOMERS)) {
    rel[id] = 10;
    greetIdx[id] = 0;
  }
  return {
    day: 1,
    money: 0,
    rep: 50,
    rel,
    greetIdx,
    secretsSeen: [],
    servedTotal: 0,
    perfectTotal: 0,
    queue: [],
    queuePos: 0,
    currentId: null,
    dayEarned: 0,
    dayPerfects: 0,
    dayServed: 0,
    storyShownFor: 0, // באיזה פרק כבר הוצג כרטיס הסיפור
  };
}

// ---------- HUD ----------

function updateHUD() {
  $("hud").classList.remove("hidden");
  $("hud-day").textContent = `יום ${state.day} מתוך ${FINAL_DAY}`;
  $("hud-chapter").textContent = `פרק ${chapterForDay(state.day)}`;
  $("hud-money").textContent = `₪${state.money}`;
  $("hud-rep").textContent = `⭐ ${state.rep}`;
}

// ---------- זרימת יום ----------

function startDay() {
  const chapter = chapterForDay(state.day);
  updateHUD();

  // כרטיס פרק — פעם אחת בתחילת כל פרק
  if (chapter > state.storyShownFor) {
    state.storyShownFor = chapter;
    const ch = CHAPTERS[chapter - 1];
    $("story-num").textContent = `— פרק ${ch.num} —`;
    $("story-title").textContent = ch.title;
    $("story-text").textContent = ch.text;
    showScreen("screen-story");
    save();
    return;
  }
  buildQueueAndGo();
}

function buildQueueAndGo() {
  const chapter = chapterForDay(state.day);
  const pool = Object.values(CUSTOMERS)
    .filter((c) => c.unlockChapter <= chapter)
    .map((c) => c.id);

  // תור היום: ערבוב המאגר, השלמה מחזורית עד למכסה
  let q = shuffle(pool);
  while (q.length < CUSTOMERS_PER_DAY) q = q.concat(shuffle(pool));
  state.queue = q.slice(0, CUSTOMERS_PER_DAY);
  state.queuePos = 0;
  state.dayEarned = 0;
  state.dayPerfects = 0;
  state.dayServed = 0;
  save();
  nextCustomer();
}

function nextCustomer() {
  if (state.queuePos >= state.queue.length) {
    endDay();
    return;
  }
  state.currentId = state.queue[state.queuePos];
  state.queuePos++;
  showGreeting();
}

// ---------- דיאלוג ----------

function showGreeting() {
  const c = CUSTOMERS[state.currentId];
  const gi = state.greetIdx[c.id] % c.greetings.length;
  const greeting = c.greetings[gi];
  state.greetIdx[c.id]++;

  const tier = tierOf(state.rel[c.id]);
  $("cust-emoji").textContent = c.emoji;
  $("cust-name").textContent = c.name;
  $("cust-title").textContent = c.title;
  $("cust-tier").textContent = `${tier.emoji} ${tier.name} · ${state.rel[c.id]}/100`;
  $("dlg-text").textContent = greeting.text;

  const box = $("dlg-choices");
  box.innerHTML = "";
  greeting.choices.forEach((choice) => {
    const btn = document.createElement("button");
    btn.className = "choice";
    btn.textContent = choice.t;
    btn.onclick = () => onChoice(choice);
    box.appendChild(btn);
  });

  showScreen("screen-dialogue");
}

function onChoice(choice) {
  const c = CUSTOMERS[state.currentId];
  state.rel[c.id] = clamp(state.rel[c.id] + choice.rel, 0, 100);
  save();

  const sign = choice.rel > 0 ? `+${choice.rel}` : `${choice.rel}`;
  $("dlg-text").textContent = choice.reply;
  const tier = tierOf(state.rel[c.id]);
  $("cust-tier").textContent = `${tier.emoji} ${tier.name} · ${state.rel[c.id]}/100 (${sign})`;

  const box = $("dlg-choices");
  box.innerHTML = "";
  const btn = document.createElement("button");
  btn.className = "btn btn-big";
  btn.textContent = "🫓 להכין את הסביח!";
  btn.onclick = startPrep;
  box.appendChild(btn);
}

// ---------- מיני-משחק ההכנה ----------

function startPrep() {
  const c = CUSTOMERS[state.currentId];
  const chapter = chapterForDay(state.day);
  const timeLimit = Math.max(12, c.order.length * 3.5 + 8 - (state.day - 1) * 1.2); // שניות

  prep = {
    order: c.order,
    idx: 0,
    mistakes: 0,
    timeLimit,
    startTime: performance.now(),
    timerId: null,
    finished: false,
  };

  // פתק ההזמנה
  $("ticket-note").textContent = c.orderNote;
  const list = $("ticket-list");
  list.innerHTML = "";
  c.order.forEach((key, i) => {
    const li = document.createElement("li");
    li.textContent = `${INGREDIENTS[key].emoji} ${INGREDIENTS[key].name}`;
    if (i === 0) li.classList.add("current");
    list.appendChild(li);
  });

  // מפרק 3 והלאה הפתק מיטשטש אחרי כמה שניות — אתגר זיכרון
  const ticket = $("ticket");
  ticket.classList.remove("blurred");
  if (chapter >= 3) {
    setTimeout(() => {
      if (prep && !prep.finished) ticket.classList.add("blurred");
    }, 5000);
  }

  // פיתה ריקה
  const pita = $("pita");
  pita.querySelectorAll(".layer").forEach((el) => el.remove());

  // כפתורי מרכיבים
  const grid = $("ing-grid");
  grid.innerHTML = "";
  Object.entries(INGREDIENTS).forEach(([key, ing]) => {
    const btn = document.createElement("button");
    btn.className = "ing-btn";
    btn.dataset.key = key;
    btn.innerHTML = `<span class="ing-emoji">${ing.emoji}</span><span>${ing.name}</span>`;
    btn.onclick = () => onIngredient(key, btn);
    grid.appendChild(btn);
  });

  $("mistakes").textContent = "❌ 0";
  $("timer-fill").style.width = "100%";
  $("timer-fill").classList.remove("low");

  showScreen("screen-prep");

  prep.timerId = setInterval(() => {
    const elapsed = (performance.now() - prep.startTime) / 1000;
    const remain = Math.max(0, 1 - elapsed / prep.timeLimit);
    const fill = $("timer-fill");
    fill.style.width = `${remain * 100}%`;
    fill.classList.toggle("low", remain < 0.25);
    if (remain <= 0) finishPrep(false);
  }, 100);
}

function onIngredient(key, btn) {
  if (!prep || prep.finished) return;

  if (key === prep.order[prep.idx]) {
    // שכבה נכונה
    const ing = INGREDIENTS[key];
    const layer = document.createElement("div");
    layer.className = "layer";
    layer.style.background = ing.color;
    layer.textContent = `${ing.emoji} ${ing.name}`;
    $("pita").appendChild(layer);

    const items = $("ticket-list").children;
    items[prep.idx].classList.add("done");
    items[prep.idx].classList.remove("current");
    prep.idx++;
    if (prep.idx < prep.order.length) items[prep.idx].classList.add("current");
    else finishPrep(true);
  } else {
    prep.mistakes++;
    $("mistakes").textContent = `❌ ${prep.mistakes}`;
    btn.classList.add("shake");
    setTimeout(() => btn.classList.remove("shake"), 350);
  }
}

function finishPrep(completed) {
  if (!prep || prep.finished) return;
  prep.finished = true;
  clearInterval(prep.timerId);

  const elapsed = (performance.now() - prep.startTime) / 1000;
  const timeRatio = elapsed / prep.timeLimit;

  let quality;
  if (!completed) quality = "bad";
  else if (prep.mistakes === 0 && timeRatio < 0.75) quality = "perfect";
  else if (prep.mistakes <= 2) quality = "good";
  else quality = "bad";

  showReaction(quality);
}

// ---------- תגובה ותגמול ----------

function showReaction(quality) {
  const c = CUSTOMERS[state.currentId];

  const relDelta = { perfect: 8, good: 3, bad: -6 }[quality];
  const repDelta = { perfect: 3, good: 1, bad: -2 }[quality];
  const baseTip = { perfect: 8, good: 4, bad: 0 }[quality];
  const tip = baseTip > 0 ? baseTip + Math.floor(state.rel[c.id] / 20) : 0;
  const earned = PRICE + tip;

  state.rel[c.id] = clamp(state.rel[c.id] + relDelta, 0, 100);
  state.rep = clamp(state.rep + repDelta, 0, 100);
  state.money += earned;
  state.dayEarned += earned;
  state.dayServed++;
  state.servedTotal++;
  if (quality === "perfect") {
    state.perfectTotal++;
    state.dayPerfects++;
  }
  save();
  updateHUD();

  const badge = $("quality-badge");
  badge.className = `quality-badge ${quality}`;
  badge.textContent = { perfect: "✨ סביח מושלם!", good: "👍 סביח טוב", bad: "😬 סביח... בערך" }[quality];

  $("react-emoji").textContent = c.emoji;
  $("react-name").textContent = c.name;
  $("react-text").textContent = pick(c.reactions[quality]);

  const relSign = relDelta > 0 ? `+${relDelta}` : `${relDelta}`;
  $("reward-line").textContent =
    `💰 ₪${PRICE}` + (tip > 0 ? ` + טיפ ₪${tip}` : "") + `  ·  ❤️ ${relSign}  ·  ⭐ ${repDelta > 0 ? "+" : ""}${repDelta}`;

  const btn = $("btn-next-cust");
  btn.textContent = state.queuePos < state.queue.length ? "הלקוח הבא ←" : "לסגור את היום 🌇";
  btn.onclick = afterReaction;

  showScreen("screen-reaction");
}

function afterReaction() {
  const c = CUSTOMERS[state.currentId];
  // סוד נחשף כשמגיעים לדרגת ״חבר״
  if (state.rel[c.id] >= 50 && !state.secretsSeen.includes(c.id)) {
    state.secretsSeen.push(c.id);
    save();
    $("secret-title").textContent = c.secret.title;
    $("secret-text").textContent = c.secret.text;
    $("btn-secret-ok").onclick = nextCustomer;
    showScreen("screen-secret");
    return;
  }
  nextCustomer();
}

// ---------- סיום יום ----------

function endDay() {
  const isFinal = state.day >= FINAL_DAY;

  $("summary-title").textContent = `סוף יום ${state.day} 🌇`;
  $("summary-stats").innerHTML = [
    `🫓 סביחים שהוגשו: <b>${state.dayServed}</b>`,
    `✨ מושלמים: <b>${state.dayPerfects}</b>`,
    `💰 הכנסות היום: <b>₪${state.dayEarned}</b>`,
    `⭐ מוניטין: <b>${state.rep}/100</b>`,
    `👛 סה״כ בקופה: <b>₪${state.money}</b>`,
  ].join("<br>");

  const btn = $("btn-next-day");
  btn.textContent = isFinal ? "לגלות איך זה נגמר... ✨" : `ליום ${state.day + 1} ←`;
  btn.onclick = () => {
    if (isFinal) {
      showEnding();
    } else {
      state.day++;
      save();
      startDay();
    }
  };

  showScreen("screen-summary");
}

// ---------- סיומות ----------

function computeEnding() {
  const rels = Object.keys(CUSTOMERS).map((id) => state.rel[id]);
  const allFriends = rels.every((r) => r >= 50);
  if (allFriends) return ENDINGS.legend;
  if (state.rel.mahmoud >= 70) return ENDINGS.bridge;
  if (state.money >= 1100) return ENDINGS.chain;
  return ENDINGS.simple;
}

function showEnding() {
  const end = computeEnding();
  $("ending-emoji").textContent = end.emoji;
  $("ending-title").textContent = end.title;
  $("ending-text").textContent = end.text;

  const best = Object.values(CUSTOMERS)
    .map((c) => ({ c, r: state.rel[c.id] }))
    .sort((a, b) => b.r - a.r)[0];

  $("ending-stats").innerHTML = [
    `🫓 סה״כ סביחים: <b>${state.servedTotal}</b>`,
    `✨ מושלמים: <b>${state.perfectTotal}</b>`,
    `💰 הכנסות: <b>₪${state.money}</b>`,
    `⭐ מוניטין סופי: <b>${state.rep}/100</b>`,
    `🏆 הלקוח הכי קרוב: <b>${best.c.emoji} ${best.c.name}</b> (${best.r}/100)`,
    `📖 סודות שנחשפו: <b>${state.secretsSeen.length}/${Object.keys(CUSTOMERS).length}</b>`,
  ].join("<br>");

  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  showScreen("screen-ending");
}

// ---------- חלון קשרים ----------

function openRels() {
  const chapter = chapterForDay(state.day);
  const box = $("rels-list");
  box.innerHTML = "";
  Object.values(CUSTOMERS).forEach((c) => {
    const locked = c.unlockChapter > chapter;
    const row = document.createElement("div");
    row.className = "rel-row";
    if (locked) {
      row.innerHTML = `<span class="rel-emoji">❓</span><span class="rel-name">???</span><span class="rel-tier">יגיע בפרק ${c.unlockChapter}</span>`;
    } else {
      const r = state.rel[c.id];
      const tier = tierOf(r);
      row.innerHTML =
        `<span class="rel-emoji">${c.emoji}</span>` +
        `<span class="rel-name">${c.name}</span>` +
        `<span class="rel-bar"><span class="rel-bar-fill" style="width:${r}%; display:block"></span></span>` +
        `<span class="rel-tier">${tier.emoji} ${tier.name}</span>`;
    }
    box.appendChild(row);
  });
  $("modal-rels").classList.remove("hidden");
}

// ---------- אתחול ----------

function startNewGame() {
  state = freshState();
  save();
  startDay();
}

function continueGame(saved) {
  state = saved;
  updateHUD();
  startDay();
}

function init() {
  $("btn-new").onclick = startNewGame;
  $("btn-story-go").onclick = buildQueueAndGo;
  $("btn-rels").onclick = openRels;
  $("btn-rels-close").onclick = () => $("modal-rels").classList.add("hidden");
  $("btn-restart").onclick = () => {
    state = freshState();
    save();
    startDay();
  };

  const saved = loadSave();
  if (saved && saved.day) {
    const btnC = $("btn-continue");
    btnC.classList.remove("hidden");
    btnC.textContent = `המשך משחק (יום ${saved.day})`;
    btnC.onclick = () => continueGame(saved);
  }
}

init();
