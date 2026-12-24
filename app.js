const FALLBACK_CSV = `category,points,q,opt0,opt1,opt2,opt3,ans
جغرافیا,100,پایتخت ژاپن کدام شهر است؟,سئول,توکیو,کیوتو,اوزاکا,1
جغرافیا,200,بزرگ‌ترین اقیانوس زمین کدام است؟,اطلس,هند,آرام,منجمد شمالی,2
جغرافیا,400,کدام کشور بیشترین همسایه زمینی را دارد؟,روسیه,چین,برزیل,آلمان,1
جغرافیا,600,دریاچه بایکال در کدام کشور است؟,مغولستان,قزاقستان,روسیه,کانادا,2
جغرافیا,800,تنگه هرمز کدام دو پهنه آبی را وصل می‌کند؟,خلیج فارس و دریای عمان,دریای سرخ و خلیج عدن,دریای خزر و سیاه,خلیج فارس و سرخ,0
جغرافیا,1000,کوچک‌ترین عضو مستقل سازمان ملل از نظر مساحت؟,موناکو,سان مارینو,لیختن‌اشتاین,آندورا,0
علم روزمره,100,چرا آسمان در روز آبی دیده می‌شود؟,انعکاس دریا,پراکندگی نور خورشید,جذب ازون,دمای جو,1
علم روزمره,200,ویتامین مرتبط با تابش خورشید کدام است؟,C,D,A,B12,1
علم روزمره,400,چرا آب در ارتفاعات زودتر می‌جوشد؟,فشار هوا کمتر است,دما پایین‌تر است,چگالی بیشتر است,اکسیژن کمتر است,0
علم روزمره,600,در کدام مایع یخ شناور نمی‌ماند؟,آب مقطر,آب نمک,الکل خالص,آب گرم,2
علم روزمره,800,اثر دوپلر را کجا واضح‌تر می‌شنویم؟,آژیر آمبولانس,پژواک غار,رنگین‌کمان,رعدوبرق,0
علم روزمره,1000,کدام فلز در دمای اتاق مایع است؟,گالیوم,جیوه,سدیم,آلومینیوم,1`;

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
let boardState = []; // { qObj, bonus: 'none' | 'double' | 'risk' }
let usedCells = new Set();
let teams = [];
let pickerIdx = 0;
let currentCell = null;
let buzzyTeam = null;
let lockedTeams = new Set();
let historyStack = [];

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

function openCell(cIdx, pIdx, key) {
  const slot = boardState[cIdx][pIdx];
  currentCell = { cIdx, pIdx, key, pts: bank.points[pIdx], catName: bank.categories[cIdx].name, ...slot };
  buzzyTeam = null;
  lockedTeams.clear();

  document.getElementById("qMeta").textContent = `${currentCell.catName} • ${currentCell.pts} امتیاز • انتخاب‌کننده: ${teams[pickerIdx].name}`;
  const badge = document.getElementById("bonusBadge");
  badge.className = "bonus-badge";
  if (currentCell.bonus === "double") {
    badge.classList.add("double");
    badge.textContent = "خانه ویژه: دوبرابر اگر درست گفت";
  } else if (currentCell.bonus === "risk") {
    badge.classList.add("risk");
    badge.textContent = "خانه ویژه: اگر اشتباه گفت منفی به اندازه ارزش سوال";
  } else {
    badge.classList.add("hidden");
  }

  document.getElementById("qText").textContent = currentCell.qObj.q;
  const optsEl = document.getElementById("qOptions");
  optsEl.innerHTML = "";
  currentCell.qObj.opts.forEach((opt, i) => {
    const d = document.createElement("div");
    d.className = "opt";
    d.dataset.opt = i;
    d.textContent = `${["الف", "ب", "ج", "د"][i]}. ${opt}`;
    optsEl.appendChild(d);
  });

  const ansBox = document.getElementById("qAnswerBox");
  ansBox.className = "answer-box";
  ansBox.textContent = `پاسخ درست: ${currentCell.qObj.opts[currentCell.qObj.ans]}`;

  updateBuzzerUI();
  document.getElementById("qModal").classList.add("open");
  renderScoreboard();
}

function updateBuzzerUI() {
  const banner = document.getElementById("buzzerBanner");
  const hasBuzz = buzzyTeam !== null;
  banner.classList.toggle("active", hasBuzz);
  banner.textContent = hasBuzz
    ? `در حال پاسخ: ${teams[buzzyTeam].name} (کلید ${buzzyTeam + 1})`
    : `منتظر بازر با کلیدهای 1 تا ${teams.length}...`;
  document.getElementById("btnCorrect").disabled = !hasBuzz;
  document.getElementById("btnWrong").disabled = !hasBuzz;
  document.getElementById("btn5050").disabled = !hasBuzz || teams[buzzyTeam].used5050;
}

function revealAnswer() {
  if (!currentCell) return;
  document.getElementById("qAnswerBox").classList.add("show");
  document.querySelectorAll(".opt").forEach(el => {
    if (Number(el.dataset.opt) === currentCell.qObj.ans) el.classList.add("correct");
  });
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
  currentCell = null; buzzyTeam = null; lockedTeams.clear();
  document.getElementById("qModal").classList.remove("open");
  renderBoard(); renderScoreboard();
}

window.addEventListener("keydown", (e) => {
  if (!currentCell || buzzyTeam !== null) return;
  const num = Number(e.key);
  if (num >= 1 && num <= teams.length) {
    const idx = num - 1;
    if (lockedTeams.has(idx)) return;
    buzzyTeam = idx;
    updateBuzzerUI(); renderScoreboard();
  }
});

document.getElementById("countInput").oninput = renderTeamInputs;
document.getElementById("startGameBtn").onclick = startGame;
document.getElementById("btnReveal").onclick = revealAnswer;
document.getElementById("btnUnlock").onclick = () => { buzzyTeam = null; lockedTeams.clear(); updateBuzzerUI(); renderScoreboard(); };

document.getElementById("btn5050").onclick = () => {
  if (!currentCell || buzzyTeam === null) return;
  const t = teams[buzzyTeam];
  if (t.used5050) return;
  const wrongs = [...document.querySelectorAll(".opt")].map(el => Number(el.dataset.opt)).filter(i => i !== currentCell.qObj.ans);
  wrongs.sort(() => Math.random() - 0.5).slice(0, 2).forEach(i => document.querySelector(`.opt[data-opt="${i}"]`)?.classList.add("dimmed"));
  t.used5050 = true;
  updateBuzzerUI(); renderScoreboard();
};

document.getElementById("btnCorrect").onclick = () => {
  if (!currentCell || buzzyTeam === null) return;
  pushHistory();
  const gain = currentCell.bonus === "double" ? currentCell.pts * 2 : currentCell.pts;
  teams[buzzyTeam].score += gain;
  pickerIdx = buzzyTeam;
  revealAnswer();
  setTimeout(closeQuestion, 650);
};

document.getElementById("btnWrong").onclick = () => {
  if (!currentCell || buzzyTeam === null) return;
  pushHistory();
  if (currentCell.bonus === "risk") {
    teams[buzzyTeam].score -= currentCell.pts;
  }
  lockedTeams.add(buzzyTeam);
  buzzyTeam = null;
  if (lockedTeams.size >= teams.length) {
    revealAnswer();
    setTimeout(closeQuestion, 900);
  } else {
    updateBuzzerUI(); renderScoreboard();
  }
};

document.getElementById("btnCloseQ").onclick = () => { revealAnswer(); setTimeout(closeQuestion, 350); };

document.getElementById("btnUndo").onclick = () => {
  const snap = historyStack.pop();
  if (!snap) return;
  teams.forEach((t, i) => { t.score = snap.scores[i]; t.used5050 = snap.used5050[i]; });
  pickerIdx = snap.pickerIdx;
  usedCells = new Set(snap.usedCells);
  renderBoard(); renderScoreboard();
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