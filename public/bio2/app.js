/* ---------- ตารางโคดอน ---------- */
const CODONS = [
  ["Phe (ฟีนิลอะลานีน)", "UUU UUC"],
  ["Leu (ลิวซีน)", "UUA UUG CUU CUC CUA CUG"],
  ["Ile (ไอโซลิวซีน)", "AUU AUC AUA"],
  ["Met (เมไทโอนีน) · เริ่ม", "AUG"],
  ["Val (วาลีน)", "GUU GUC GUA GUG"],
  ["Ser (ซีรีน)", "UCU UCC UCA UCG AGU AGC"],
  ["Pro (โพรลีน)", "CCU CCC CCA CCG"],
  ["Thr (ทรีโอนีน)", "ACU ACC ACA ACG"],
  ["Ala (อะลานีน)", "GCU GCC GCA GCG"],
  ["Tyr (ไทโรซีน)", "UAU UAC"],
  ["His (ฮิสทิดีน)", "CAU CAC"],
  ["Gln (กลูตามีน)", "CAA CAG"],
  ["Asn (แอสพาราจีน)", "AAU AAC"],
  ["Lys (ไลซีน)", "AAA AAG"],
  ["Asp (แอสพาร์เทต)", "GAU GAC"],
  ["Glu (กลูตาเมต)", "GAA GAG"],
  ["Cys (ซีสเทอีน)", "UGU UGC"],
  ["Trp (ทริปโตเฟน)", "UGG"],
  ["Arg (อาร์จินีน)", "CGU CGC CGA CGG AGA AGG"],
  ["Gly (ไกลซีน)", "GGU GGC GGA GGG"],
  ["หยุด (Stop)", "UAA UAG UGA"]
];

function renderCodons(){
  const box = document.getElementById("codons");
  if(!box) return;
  box.innerHTML = CODONS.map(([aa, bases]) => {
    const stop = aa.startsWith("หยุด");
    return `<div class="codon${stop ? " stop" : ""}">
      <span class="aa">${aa}</span>
      <span class="bases">${bases}</span>
    </div>`;
  }).join("");
}

/* ---------- tabs ---------- */
function setupTabs(){
  const tabs = [...document.querySelectorAll(".tab")];
  const panels = [...document.querySelectorAll(".tab-panel")];
  const show = (name) => {
    tabs.forEach(t => t.classList.toggle("is-active", t.dataset.tab === name));
    panels.forEach(p => p.classList.toggle("is-active", p.id === "tab-" + name));
    if(location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  tabs.forEach(t => t.addEventListener("click", () => show(t.dataset.tab)));
  const initial = location.hash.replace("#", "");
  if(["summary","quiz","cards"].includes(initial)) show(initial);
}

/* ---------- quiz ---------- */
const quiz = {
  deck: [], i: 0, correct: 0, answers: [], locked: false, size: 30
};

const $ = (id) => document.getElementById(id);

function shuffle(arr){
  const a = arr.slice();
  for(let i = a.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function startQuiz(n, pool){
  quiz.deck = shuffle(pool ? pool : QUIZ).slice(0, n)
    .map(q => ({ ...q, order: shuffle([0, 1, 2, 3]) }));
  quiz.i = 0; quiz.correct = 0; quiz.answers = []; quiz.locked = false;
  $("quizStart").hidden = true;
  $("quizDone").hidden = true;
  $("quizRun").hidden = false;
  $("qTotal").textContent = quiz.deck.length;
  renderQuestion();
}

function renderQuestion(){
  const q = quiz.deck[quiz.i];
  quiz.locked = false;
  $("qIndex").textContent = quiz.i + 1;
  $("progressBar").style.width = ((quiz.i) / quiz.deck.length * 100) + "%";
  $("qTopic").textContent = q.topic;
  const figBox = $("qFig");
  if (q.fig && FIGS[q.fig]) {
    figBox.innerHTML = `<figure class="fig">${FIGS[q.fig]}</figure>`;
    figBox.hidden = false;
  } else {
    figBox.innerHTML = "";
    figBox.hidden = true;
  }
  $("qText").textContent = q.q;
  $("feedback").hidden = true;
  $("feedback").style.display = "none";

  const box = $("options");
  box.innerHTML = "";
  const keys = ["1","2","3","4"];
  q.order.forEach((srcIdx, idx) => {
    const text = q.c[srcIdx];
    const b = document.createElement("button");
    b.type = "button";
    b.className = "opt";
    b.innerHTML = `<span class="key">${keys[idx]}</span><span>${text}</span>`;
    b.addEventListener("click", () => answer(idx));
    box.appendChild(b);
  });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function answer(idx){
  if(quiz.locked) return;
  quiz.locked = true;
  const q = quiz.deck[quiz.i];
  const opts = [...document.querySelectorAll(".opt")];
  const correctIdx = q.order.indexOf(q.a);
  const ok = idx === correctIdx;
  if(ok) quiz.correct++;

  quiz.answers.push({ q, chosen: idx, ok });

  opts.forEach((b, i) => {
    b.disabled = true;
    if(i === correctIdx) b.classList.add("correct");
    else if(i === idx) b.classList.add("wrong");
    else b.classList.add("dim");
  });

  const fb = $("feedback");
  const head = $("feedbackHead");
  head.className = "feedback-head " + (ok ? "ok" : "no");
  head.textContent = ok ? "✓ ถูกต้อง" : "✗ ยังไม่ถูก";
  $("feedbackText").textContent = q.e;
  $("nextBtn").textContent = quiz.i === quiz.deck.length - 1 ? "ดูผลคะแนน →" : "ข้อถัดไป →";
  fb.hidden = false;
  fb.style.display = "block";
  $("nextBtn").focus({ preventScroll: true });
}

function nextQuestion(){
  if(!quiz.locked) return;
  quiz.i++;
  if(quiz.i >= quiz.deck.length){ finishQuiz(); return; }
  renderQuestion();
}

function finishQuiz(){
  $("quizRun").hidden = true;
  $("quizDone").hidden = false;
  $("progressBar").style.width = "100%";
  const total = quiz.deck.length;
  const pct = Math.round(quiz.correct / total * 100);
  $("scorePct").textContent = pct + "%";
  document.querySelector(".score-ring").style.setProperty("--p", pct);

  let title = "ต้องทวนอีกนิด";
  if(pct >= 80) title = "พร้อมสอบแล้ว!";
  else if(pct >= 60) title = "ใกล้แล้ว อีกนิดเดียว";
  $("doneTitle").textContent = title;
  $("doneSub").textContent = `ตอบถูก ${quiz.correct} จาก ${total} ข้อ`;

  // สรุปตามหัวข้อ
  const byTopic = {};
  quiz.answers.forEach(a => {
    const t = a.q.topic;
    byTopic[t] = byTopic[t] || { ok: 0, total: 0 };
    byTopic[t].total++;
    if(a.ok) byTopic[t].ok++;
  });
  $("topicBreakdown").innerHTML = Object.entries(byTopic)
    .sort((a, b) => (a[1].ok / a[1].total) - (b[1].ok / b[1].total))
    .map(([t, s]) => `<div class="tb-row ${s.ok === s.total ? "" : "bad-row"}">
        <span>${t}</span><b>${s.ok}/${s.total}</b></div>`).join("");

  // เก็บสถิติ
  try{
    const best = Number(localStorage.getItem("bio2-best") || 0);
    if(pct > best){
      localStorage.setItem("bio2-best", pct);
    }
    showBest();
  }catch(e){}

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showBest(){
  try{
    const best = Number(localStorage.getItem("bio2-best") || 0);
    const line = $("bestLine");
    if(best > 0 && line){
      line.hidden = false;
      line.textContent = `สถิติดีที่สุดของคุณ: ${best}%`;
    }
  }catch(e){}
}

function setupQuiz(){
  $("poolCount").textContent = QUIZ.length;
  $("start30").addEventListener("click", () => startQuiz(30));
  $("startAll").addEventListener("click", () => startQuiz(QUIZ.length));
  $("nextBtn").addEventListener("click", nextQuestion);
  $("again30").addEventListener("click", () => startQuiz(30));
  $("reviewWrong").addEventListener("click", () => {
    const wrong = quiz.answers.filter(a => !a.ok).map(a => a.q);
    if(!wrong.length){ startQuiz(30); return; }
    startQuiz(wrong.length, wrong);
  });
  showBest();

  document.addEventListener("keydown", (e) => {
    const runVisible = !$("quizRun").hidden;
    if(!runVisible) return;
    if(["1","2","3","4"].includes(e.key)) answer(Number(e.key) - 1);
    if(e.key === "Enter" && quiz.locked) nextQuestion();
  });
}

/* ---------- flashcards ---------- */
function setupCards(){
  const grid = $("cardsGrid");
  $("cardCount").textContent = CARDS.length;

  const render = (list) => {
    grid.innerHTML = list.map((c, i) => `
      <button class="flashcard" type="button" aria-label="การ์ด ${i + 1}: ${c.t}">
        <span class="inner">
          <span class="face front">
            <span class="hint">แตะเพื่อดูคำตอบ</span>
            <span class="term">${c.t}</span>
          </span>
          <span class="face back"><span class="def">${c.d}</span></span>
        </span>
      </button>`).join("");
  };

  render(CARDS);

  grid.addEventListener("click", (e) => {
    const card = e.target.closest(".flashcard");
    if(card) card.classList.toggle("flipped");
  });

  $("shuffleCards").addEventListener("click", () => {
    render(shuffle(CARDS));
  });

  $("flipAll").addEventListener("click", () => {
    const cards = [...grid.querySelectorAll(".flashcard")];
    const allFlipped = cards.every(c => c.classList.contains("flipped"));
    cards.forEach(c => c.classList.toggle("flipped", !allFlipped));
    $("flipAll").textContent = allFlipped ? "พลิกทั้งหมด" : "คว่ำทั้งหมด";
  });
}

/* ---------- figures ---------- */
function renderFigures(){
  document.querySelectorAll("[data-fig]").forEach(el => {
    const key = el.dataset.fig;
    if (FIGS[key]) el.innerHTML = FIGS[key];
  });
}

/* ---------- boot ---------- */
document.addEventListener("DOMContentLoaded", () => {
  renderCodons();
  renderFigures();
  setupTabs();
  setupQuiz();
  setupCards();
});
