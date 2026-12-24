const FALLBACK_CSV = `category,points,q,opt0,opt1,opt2,opt3,ans
جغرافیا و سفر,100,پایتخت ژاپن کدام شهر است؟,سئول,توکیو,کیوتو,اوزاکا,1
جغرافیا و سفر,200,بزرگ‌ترین اقیانوس زمین کدام است؟,اطلس,هند,آرام,منجمد شمالی,2
علم روزمره و طبیعت,100,چرا آسمان در روز آبی دیده می‌شود؟,انعکاس دریا,پراکندگی نور خورشید,جذب ازون,دمای جو,1
علم روزمره و طبیعت,200,ویتامین مرتبط با تابش خورشید کدام است؟,C,D,A,B12,1`;

function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (ch === '"' && next === '"') { cell += '"'; i++; continue; }
    if (ch === '"') { inQuotes = !inQuotes; continue; }
    if (ch === "," && !inQuotes) { row.push(cell.trim()); cell = ""; continue; }
    if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; cell = ""; continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) { row.push(cell.trim()); rows.push(row); }
  const header = rows.shift().map(h => h.toLowerCase());
  const idx = name => header.indexOf(name);
  const map = new Map();
  const pointsSet = new Set();

  rows.forEach(r => {
    const cat = r[idx("category")];
    const pts = Number(r[idx("points")]);
    const q = r[idx("q")];
    const opts = [r[idx("opt0")], r[idx("opt1")], r[idx("opt2")], r[idx("opt3")]].filter(Boolean);
    const ans = Number(r[idx("ans")]);
    if (!cat || !pts || !q) return;
    pointsSet.add(pts);
    if (!map.has(cat)) map.set(cat, []);
    map.get(cat).push({ pts, q, opts, ans });
  });

  return {
    points: [...pointsSet].sort((a, b) => a - b),
    categories: [...map.entries()].map(([name, items]) => ({ name, items }))
  };
}

let bank = parseCSV(FALLBACK_CSV);
let boardState = [];
let usedCells = new Set();
let teams = [];
let pickerIdx = 0;
let currentCell = null;
let buzzyTeam = null;
let lockedTeams = new Set();
let optionsVisible = true;
let isBlindRound = false;
let blindBonus = 100;
let historyStack = [];
let closeTimer = null;

async function loadRepoCSV() {
  try {
    const res = await fetch(`./questions.csv?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error();
    const text = await res.text();
    const parsed = parseCSV(text);
    if (parsed.categories.length && parsed.points.length) {
      bank = parsed;
      document.getElementById("bankStatus").textContent = `questions.csv بارگذاری شد (${bank.categories.length} دسته)`;
      return;
    }
  } catch (_) {}
  document.getElementById("bankStatus").textContent = "از بانک پیش‌فرض استفاده می‌شود (می‌توانید CSV محلی هم بدهید)";
}

function renderTeamInputs() {
  const n = Math.max(2, Math.min(8, Number(document.getElementById("countInput").value) || 4));
  const grid = document.getElementById("namesGrid");
  grid.innerHTML = "";
  for (let i = 0; i < n; i++) {
    const inp = document.createElement("input");
    inp.value = `گروه ${i + 1}`;
    grid.appendChild(inp);
  }
}

function buildBoard() {
  const bonusEnabled = document.getElementById("bonusToggle").value === "on";
  const coords = [];

  boardState = bank.categories.map((cat, cIdx) =>
    bank.points.map((pts, pIdx) => {
      coords.push([cIdx, pIdx]);
      const pool = cat.items.filter(x => x.pts === pts);
      const list = pool.length ? pool : cat.items;
      return { qObj: list[Math.floor(Math.random() * list.length)], bonus: "none" };
    })
  );

  if (bonusEnabled && coords.length >= 4) {
    coords.sort(() => Math.random() - 0.5);
    const chosen = coords.slice(0, 4);
    boardState[chosen[0][0]][chosen[0][1]].bonus = "double";
    boardState[chosen[1][0]][chosen[1][1]].bonus = "double";
    boardState[chosen[2][0]][chosen[2][1]].bonus = "risk";
    boardState[chosen[3][0]][chosen[3][1]].bonus = "risk";
  }
  usedCells.clear();
}

function startGame() {
  const inputs = [...document.querySelectorAll("#namesGrid input")];
  teams = inputs.map((el, i) => ({ id: i, name: el.value.trim() || `گروه ${i + 1}`, score: 0, used5050: false }));
  blindBonus = Math.max(0, Number(document.getElementById("blindBonusInput").value) || 0);
  pickerIdx = Math.floor(Math.random() * teams.length);
  historyStack = [];
  buildBoard();

  document.getElementById("setupScreen").classList.add("hidden");
  document.getElementById("gameScreen").classList.remove("hidden");
  renderScoreboard();
  renderBoard();
}

function renderScoreboard() {
  const sb = document.getElementById("scoreboard");
  sb.innerHTML = "";
  teams.forEach((t, i) => {
    const div = document.createElement("div");
    div.className = `player ${currentCell === null && pickerIdx === i ? "picker" : ""} ${buzzyTeam === i ? "buzzed" : ""} ${lockedTeams.has(i) ? "locked" : ""}`;
    div.innerHTML = `
      <div class="name">${t.name} <span class="key-hint">[کلید ${i + 1}]</span></div>
      <div class="score">${t.score}</div>
      <div class="muted" style="margin:4px 0 0;">50/50: ${t.used5050 ? "مصرف‌شده" : "دارد"}</div>
    `;
    sb.appendChild(div);
  });
  document.getElementById("btnUndo").disabled = historyStack.length === 0;
}

function renderBoard() {
  const board = document.getElementById("board");
  board.style.setProperty("--cols", bank.categories.length);
  board.innerHTML = "";

  bank.categories.forEach(cat => {
    const el = document.createElement("div");
    el.className = "cat";
    el.textContent = cat.name;
    board.appendChild(el);
  });

  bank.points.forEach((pts, pIdx) => {
    bank.categories.forEach((cat, cIdx) => {
      const key = `${cIdx}:${pIdx}`;
      const cell = document.createElement("div");
      cell.className = "cell" + (usedCells.has(key) ? " used" : "");
      cell.textContent = pts;
      if (!usedCells.has(key)) cell.onclick = () => openCell(cIdx, pIdx, key);
      board.appendChild(cell);
    });
  });
}

function triggerBuzz(idx) {
  if (!currentCell || buzzyTeam !== null) return;
  if (idx < 0 || idx >= teams.length || lockedTeams.has(idx)) return;
  buzzyTeam = idx;
  updateBuzzerUI();
  renderScoreboard();
}

function renderTouchBuzzers() {
  const wrap = document.getElementById("touchBuzzers");
  if (!wrap) return;
  wrap.innerHTML = "";
  teams.forEach((t, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    const isLocked = lockedTeams.has(i);
    const isActive = buzzyTeam === i;
    btn.className = `buzz-square ${isActive ? "active" : ""} ${isLocked ? "locked" : ""}`;
    btn.disabled = isLocked || (buzzyTeam !== null && !isActive);
    btn.innerHTML = `<span class="num">${i + 1}</span><span class="lbl">${t.name}</span>`;
    btn.onclick = () => triggerBuzz(i);
    wrap.appendChild(btn);
  });
}

function hasAllFourIntactOptions() {
  const opts = [...document.querySelectorAll(".opt")];
  if (opts.length !== 4) return false;
  return opts.every(el => !el.classList.contains("dimmed") && !el.classList.contains("wrong-pick"));
}

function openCell(cIdx, pIdx, key) {
  clearTimeout(closeTimer);
  const slot = boardState[cIdx][pIdx];
  currentCell = { cIdx, pIdx, key, pts: bank.points[pIdx], catName: bank.categories[cIdx].name, ...slot };
  buzzyTeam = null;
  lockedTeams.clear();

  isBlindRound = document.getElementById("blindModeToggle").value === "on";
  optionsVisible = !isBlindRound;

  document.getElementById("qMeta").textContent = `${currentCell.catName} • ${currentCell.pts} امتیاز • انتخاب‌کننده: ${teams[pickerIdx].name}`;

  const bonusBadge = document.getElementById("bonusBadge");
  bonusBadge.className = "bonus-badge";
  if (currentCell.bonus === "double") {
    bonusBadge.classList.add("double");
    bonusBadge.textContent = "خانه ویژه: دوبرابر اگر درست گفت";
  } else if (currentCell.bonus === "risk") {
    bonusBadge.classList.add("risk");
    bonusBadge.textContent = "خانه ویژه: اگر اشتباه گفت منفی به اندازه ارزش سوال";
  } else {
    bonusBadge.classList.add("hidden");
  }

  const blindBadge = document.getElementById("blindBadge");
  if (isBlindRound) {
    blindBadge.className = "blind-badge";
    blindBadge.textContent = `بدون گزینه (+${blindBonus} جایزه)`;
  } else {
    blindBadge.className = "blind-badge hidden";
  }

  document.getElementById("qText").textContent = currentCell.qObj.q;

  const optsEl = document.getElementById("qOptions");
  optsEl.innerHTML = "";
  currentCell.qObj.opts.forEach((opt, i) => {
    const d = document.createElement("div");
    d.className = "opt";
    d.dataset.opt = i;
    d.textContent = `${["الف", "ب", "ج", "د"][i]}. ${opt}`;
    d.onclick = () => handleOptionClick(i, d);
    optsEl.appendChild(d);
  });

  const ansBox = document.getElementById("qAnswerBox");
  ansBox.className = "answer-box";
  ansBox.textContent = `پاسخ درست: ${currentCell.qObj.opts[currentCell.qObj.ans]}`;

  syncOptionsVisibility();
  updateBuzzerUI();
  document.getElementById("qModal").classList.add("open");
  renderScoreboard();
}

function syncOptionsVisibility() {
  const optsEl = document.getElementById("qOptions");
  const blindActions = document.getElementById("blindActions");
  const btnBlindCorrect = document.getElementById("btnCorrectBlind");

  optsEl.classList.toggle("hidden", !optionsVisible);
  blindActions.classList.toggle("hidden", optionsVisible);
  btnBlindCorrect.classList.toggle("hidden", optionsVisible);
}

function updateBuzzerUI(wrongNotice = "") {
  const banner = document.getElementById("buzzerBanner");
  const hasBuzz = buzzyTeam !== null;
  banner.classList.remove("active", "wrong-state");

  if (wrongNotice) {
    banner.classList.add("wrong-state");
    banner.textContent = wrongNotice;
  } else if (hasBuzz) {
    banner.classList.add("active");
    banner.textContent = `در حال پاسخ: ${teams[buzzyTeam].name} (کلید/مربع ${buzzyTeam + 1})`;
  } else {
    banner.textContent = `منتظر بازر با کلیدهای 1 تا ${teams.length} یا مربع‌های زیر...`;
  }

  document.getElementById("btnCorrect").disabled = !hasBuzz;
  document.getElementById("btnCorrectBlind").disabled = !hasBuzz || optionsVisible;
  document.getElementById("btnWrong").disabled = !hasBuzz;

  // کارت ۵۰/۵۰ فقط برای گروه اول و زمانی که دقیقاً ۴ گزینه دست‌نخورده باقی مانده باشد
  const canUse5050 =
    hasBuzz &&
    optionsVisible &&
    !teams[buzzyTeam].used5050 &&
    lockedTeams.size === 0 &&
    hasAllFourIntactOptions();

  document.getElementById("btn5050").disabled = !canUse5050;
  renderTouchBuzzers();
}

// نمایش پاسخ برای داور بدون باز کردن گزینه‌ها در حالت بدون گزینه
function revealAnswer() {
  if (!currentCell) return;
  document.getElementById("qAnswerBox").classList.add("show");
  if (optionsVisible) {
    document.querySelectorAll(".opt").forEach(el => {
      if (Number(el.dataset.opt) === currentCell.qObj.ans) el.classList.add("correct");
    });
  }
}

function pushHistory() {
  historyStack.push({
    scores: teams.map(t => t.score),
    used5050: teams.map(t => t.used5050),
    pickerIdx,
    usedCells: [...usedCells]
  });
}

function closeQuestion() {
  if (currentCell) usedCells.add(currentCell.key);
  currentCell = null;
  buzzyTeam = null;
  lockedTeams.clear();
  document.getElementById("qModal").classList.remove("open");
  renderBoard();
  renderScoreboard();
}

function awardCorrect(withBlindBonus) {
  if (!currentCell || buzzyTeam === null) return;
  pushHistory();
  const baseGain = currentCell.bonus === "double" ? currentCell.pts * 2 : currentCell.pts;
  const bonusGain = withBlindBonus && !optionsVisible ? blindBonus : 0;
  teams[buzzyTeam].score += baseGain + bonusGain;
  pickerIdx = buzzyTeam;
  revealAnswer();
  closeTimer = setTimeout(closeQuestion, 750);
}

function handleWrong() {
  if (!currentCell || buzzyTeam === null) return;
  pushHistory();
  const failedTeam = buzzyTeam;
  if (currentCell.bonus === "risk") {
    teams[failedTeam].score -= currentCell.pts;
  }
  lockedTeams.add(failedTeam);
  buzzyTeam = null;

  if (lockedTeams.size >= teams.length) {
    optionsVisible = true;
    syncOptionsVisibility();
    revealAnswer();
    updateBuzzerUI("همه گروه‌ها پاسخ اشتباه دادند؛ خانه بسته می‌شود.");
    closeTimer = setTimeout(closeQuestion, 950);
  } else {
    updateBuzzerUI(`پاسخ ${teams[failedTeam].name} قرمز/قفل شد؛ روی مربع بقیه گروه‌ها بزنید.`);
    renderScoreboard();
  }
}

function handleOptionClick(optIndex, el) {
  if (!currentCell || buzzyTeam === null || !optionsVisible) return;
  if (optIndex === currentCell.qObj.ans) {
    el.classList.add("correct");
    awardCorrect(false);
  } else {
    el.classList.add("wrong-pick");
    handleWrong();
  }
}

window.addEventListener("keydown", (e) => {
  if (!currentCell || buzzyTeam !== null) return;
  const num = Number(e.key);
  if (num >= 1 && num <= teams.length) {
    triggerBuzz(num - 1);
  }
});

document.getElementById("countInput").oninput = renderTeamInputs;
document.getElementById("startGameBtn").onclick = startGame;
document.getElementById("btnShowOptions").onclick = () => {
  optionsVisible = true;
  syncOptionsVisibility();
  updateBuzzerUI();
};
document.getElementById("btnReveal").onclick = revealAnswer;
document.getElementById("btnUnlock").onclick = () => {
  buzzyTeam = null;
  lockedTeams.clear();
  updateBuzzerUI();
  renderScoreboard();
};

document.getElementById("btn5050").onclick = () => {
  if (!currentCell || buzzyTeam === null || !optionsVisible) return;
  if (lockedTeams.size > 0 || !hasAllFourIntactOptions()) return;
  const t = teams[buzzyTeam];
  if (t.used5050) return;
  const wrongs = [...document.querySelectorAll(".opt")].map(el => Number(el.dataset.opt)).filter(i => i !== currentCell.qObj.ans);
  wrongs.sort(() => Math.random() - 0.5).slice(0, 2).forEach(i => document.querySelector(`.opt[data-opt="${i}"]`)?.classList.add("dimmed"));
  t.used5050 = true;
  updateBuzzerUI();
  renderScoreboard();
};

document.getElementById("btnCorrectBlind").onclick = () => awardCorrect(true);
document.getElementById("btnCorrect").onclick = () => awardCorrect(false);
document.getElementById("btnWrong").onclick = handleWrong;
document.getElementById("btnCloseQ").onclick = () => {
  optionsVisible = true;
  syncOptionsVisibility();
  revealAnswer();
  closeTimer = setTimeout(closeQuestion, 400);
};

document.getElementById("btnUndo").onclick = () => {
  clearTimeout(closeTimer);
  const snap = historyStack.pop();
  if (!snap) return;
  teams.forEach((t, i) => { t.score = snap.scores[i]; t.used5050 = snap.used5050[i]; });
  pickerIdx = snap.pickerIdx;
  usedCells = new Set(snap.usedCells);
  renderBoard();
  renderScoreboard();
};

document.getElementById("btnResetSetup").onclick = () => {
  document.getElementById("gameScreen").classList.add("hidden");
  document.getElementById("setupScreen").classList.remove("hidden");
};

document.getElementById("csvInput").onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const parsed = parseCSV(await file.text());
  if (!parsed.categories.length || !parsed.points.length) return alert("فایل CSV معتبر نیست.");
  bank = parsed;
  document.getElementById("bankStatus").textContent = `فایل محلی بارگذاری شد (${bank.categories.length} دسته)`;
};

renderTeamInputs();
loadRepoCSV();
