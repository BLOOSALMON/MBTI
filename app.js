(function () {
  "use strict";

  const AXES = [
    { key: "EI", first: "E", second: "I" },
    { key: "SN", first: "S", second: "N" },
    { key: "TF", first: "T", second: "F" },
    { key: "JP", first: "J", second: "P" }
  ];

  const SCALE_OPTIONS = [
    { label: "매우 그렇다", value: 2 },
    { label: "약간 그렇다", value: 1 },
    { label: "약간 아니다", value: -1 },
    { label: "매우 아니다", value: -2 }
  ];

  const STATS_KEY = "haru_mbti_stats_v1";
  const LAST_SUBMIT_KEY = "haru_mbti_last_submit_v1";
  const COOKIE_KEY = "haru_mbti_cookie_ack_v1";
  const COOLDOWN_MS = 5 * 60 * 1000;

  let currentIndex = 0;
  let answers = new Array(QUESTIONS.length).fill(null);
  let currentResultCode = null;
  let previewMode = false; // true면 친구의 결과를 보는 중 (통계 미반영)

  const screens = {};
  document.querySelectorAll(".screen").forEach((el) => { screens[el.id] = el; });

  function showScreen(id) {
    Object.values(screens).forEach((el) => el.classList.remove("active"));
    screens[id].classList.add("active");
    window.scrollTo(0, 0);
  }

  function showToast(msg) {
    const toast = document.getElementById("toast");
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.remove("show"), 2000);
  }

  // ---------- 질문 진행 ----------

  function renderQuestion() {
    const q = QUESTIONS[currentIndex];
    document.getElementById("question-text").textContent = q.text;
    document.getElementById("progress-label").textContent = (currentIndex + 1) + "/" + QUESTIONS.length;
    document.getElementById("progress-fill").style.width = Math.round(((currentIndex + 1) / QUESTIONS.length) * 100) + "%";
    document.getElementById("btn-prev").style.visibility = currentIndex === 0 ? "hidden" : "visible";

    const optionsWrap = document.getElementById("options");
    optionsWrap.innerHTML = "";
    const savedAnswer = answers[currentIndex];

    SCALE_OPTIONS.forEach((opt) => {
      const btn = document.createElement("button");
      btn.className = "option-btn";
      btn.textContent = opt.label;
      if (savedAnswer && savedAnswer.value === opt.value) btn.classList.add("selected");
      btn.addEventListener("click", () => selectOption(opt.value));
      optionsWrap.appendChild(btn);
    });
  }

  function selectOption(value) {
    answers[currentIndex] = { questionId: QUESTIONS[currentIndex].id, value: value };
    renderQuestion();
    setTimeout(() => {
      if (currentIndex < QUESTIONS.length - 1) {
        currentIndex++;
        renderQuestion();
      } else {
        runScoringFlow();
      }
    }, 300);
  }

  function goPrev() {
    if (currentIndex === 0) return;
    currentIndex--;
    renderQuestion();
  }

  function startTest() {
    currentIndex = 0;
    answers = new Array(QUESTIONS.length).fill(null);
    previewMode = false;
    showScreen("screen-test");
    renderQuestion();
  }

  // 진행 중 이탈 방지
  window.addEventListener("beforeunload", (e) => {
    const inProgress = screens["screen-test"].classList.contains("active") &&
      answers.some((a) => a !== null) && !answers.every((a) => a !== null);
    if (inProgress) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  // ---------- 채점 ----------

  function computeResult() {
    const totals = { EI: 0, SN: 0, TF: 0, JP: 0 };
    QUESTIONS.forEach((q, i) => {
      const ans = answers[i];
      if (!ans) return;
      const axis = AXES.find((a) => a.key === q.axis);
      const sign = q.positivePole === axis.first ? 1 : -1;
      totals[q.axis] += sign * ans.value;
    });
    let code = "";
    AXES.forEach((axis) => {
      code += totals[axis.key] >= 0 ? axis.first : axis.second;
    });
    return code;
  }

  function runScoringFlow() {
    showScreen("screen-loading");
    const delay = 1500 + Math.random() * 1000;
    setTimeout(() => {
      const code = computeResult();
      previewMode = false;
      recordStat(code);
      renderResult(code);
      showScreen("screen-result");
    }, delay);
  }

  // ---------- 통계 (백엔드 없이 localStorage 기반 로컬 집계) ----------

  function getStats() {
    try {
      return JSON.parse(localStorage.getItem(STATS_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function recordStat(code) {
    const last = Number(localStorage.getItem(LAST_SUBMIT_KEY) || 0);
    const now = Date.now();
    if (now - last < COOLDOWN_MS) return; // 어뷰징 방지: 5분 내 재제출은 통계 미반영
    const stats = getStats();
    stats[code] = (stats[code] || 0) + 1;
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
    localStorage.setItem(LAST_SUBMIT_KEY, String(now));
  }

  function getPercentFor(code) {
    const stats = getStats();
    const total = Object.values(stats).reduce((a, b) => a + b, 0);
    if (!total || !stats[code]) return null;
    return ((stats[code] / total) * 100).toFixed(1);
  }

  // ---------- 결과 화면 렌더 ----------

  function pad(n, len) {
    return String(n).padStart(len, "0");
  }

  function renderResult(code) {
    currentResultCode = code;
    const t = TYPES[code];

    document.getElementById("result-code").textContent = t.code;
    document.getElementById("result-nickname").textContent = t.nickname;
    document.getElementById("result-summary").textContent = t.summary;

    const strengthsEl = document.getElementById("result-strengths");
    strengthsEl.innerHTML = "";
    t.strengths.slice(0, 4).forEach((s) => {
      const li = document.createElement("li");
      li.textContent = s;
      strengthsEl.appendChild(li);
    });

    const weaknessesEl = document.getElementById("result-weaknesses");
    weaknessesEl.innerHTML = "";
    t.weaknesses.slice(0, 4).forEach((s) => {
      const li = document.createElement("li");
      li.textContent = s;
      weaknessesEl.appendChild(li);
    });

    const careersEl = document.getElementById("result-careers");
    careersEl.innerHTML = "";
    t.careers.forEach((c) => {
      const span = document.createElement("span");
      span.textContent = c;
      careersEl.appendChild(span);
    });

    const stamp = document.getElementById("card-stamp");
    stamp.textContent = t.code;

    const now = new Date();
    const issueNo = "NO. " + now.getFullYear() + pad(now.getMonth() + 1, 2) + pad(now.getDate(), 2) + "-" + pad(Math.floor(Math.random() * 9999), 4);
    document.getElementById("card-issue-no").textContent = issueNo;
    document.getElementById("card-issue-date").textContent = "ISSUED " + now.getFullYear() + "." + pad(now.getMonth() + 1, 2) + "." + pad(now.getDate(), 2);
    document.getElementById("card-barcode").textContent = "▌▍▌▌▍▌▍▌▌▍▌▌▍▌";

    const pct = getPercentFor(code);
    const pctEl = document.getElementById("result-percent");
    pctEl.textContent = pct ? ("같은 유형이 전체 응답자의 " + pct + "% 있어요") : "";

    document.getElementById("btn-view-stats").style.display = previewMode ? "none" : "block";

    loadJobs(code);
  }

  // ---------- 맞춤 채용공고 (사람인 API, 로컬 프록시 경유) ----------

  function loadJobs(code) {
    const listEl = document.getElementById("jobs-list");
    const emptyEl = document.getElementById("jobs-empty");
    listEl.innerHTML = '<p class="jobs-loading">채용공고를 불러오는 중...</p>';
    emptyEl.textContent = "";

    fetch("/api/jobs?type=" + encodeURIComponent(code) + "&count=4")
      .then((res) => {
        if (!res.ok) throw new Error("bad status");
        return res.json();
      })
      .then((data) => {
        listEl.innerHTML = "";
        if (!data.jobs || !data.jobs.length) {
          emptyEl.textContent = "지금은 추천할 공고를 찾지 못했어요";
          return;
        }
        if (data.mock) {
          const note = document.createElement("p");
          note.className = "jobs-mock-note";
          note.textContent = "(사람인 access-key가 아직 연결되지 않아 예시 데이터로 보여드려요)";
          listEl.appendChild(note);
        }
        data.jobs.forEach((job) => {
          const a = document.createElement("a");
          a.className = "job-card";
          a.href = job.url || "https://oapi.saramin.co.kr/";
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          const titleSpan = document.createElement("span");
          titleSpan.className = "job-title";
          titleSpan.textContent = job.title || "제목 없음";
          const companySpan = document.createElement("span");
          companySpan.className = "job-company";
          companySpan.textContent = [job.company, job.location].filter(Boolean).join(" · ");
          const deadlineSpan = document.createElement("span");
          deadlineSpan.className = "job-deadline";
          deadlineSpan.textContent = job.deadline || "";
          a.appendChild(titleSpan);
          a.appendChild(companySpan);
          a.appendChild(deadlineSpan);
          listEl.appendChild(a);
        });
      })
      .catch(() => {
        listEl.innerHTML = "";
        emptyEl.textContent = "지금은 채용공고를 불러올 수 없어요";
      });
  }

  // ---------- 이미지 저장 / 공유 ----------

  function saveImage() {
    if (typeof html2canvas === "undefined") {
      showToast("이미지 생성에 실패했어요. 화면을 캡처해주세요");
      return;
    }
    const btn = document.getElementById("btn-save-image");
    const originalText = btn.textContent;
    btn.textContent = "저장 중...";
    html2canvas(document.getElementById("result-capture"), { backgroundColor: "#eef6f2", scale: 2 })
      .then((canvas) => {
        const link = document.createElement("a");
        link.download = "haru-mbti-" + currentResultCode + ".png";
        link.href = canvas.toDataURL("image/png");
        link.click();
        btn.textContent = originalText;
        showToast("저장 완료!");
      })
      .catch(() => {
        btn.textContent = originalText;
        showToast("이미지 생성에 실패했어요. 화면을 캡처해주세요");
      });
  }

  function copyLink() {
    const url = location.href.split("#")[0] + "#/result/" + currentResultCode.toLowerCase();
    navigator.clipboard.writeText(url).then(() => {
      showToast("링크가 복사되었어요");
    }).catch(() => {
      showToast("복사에 실패했어요");
    });
  }

  function nativeShare() {
    const t = TYPES[currentResultCode];
    const url = location.href.split("#")[0] + "#/result/" + currentResultCode.toLowerCase();
    if (navigator.share) {
      navigator.share({ title: "하루MBTI - " + t.code + " " + t.nickname, text: "내 MBTI는 " + t.code + " (" + t.nickname + ")! 너도 해봐", url: url }).catch(() => {});
    } else {
      copyLink();
    }
  }

  // ---------- 통계 화면 ----------

  function renderStats() {
    const stats = getStats();
    const total = Object.values(stats).reduce((a, b) => a + b, 0);
    document.getElementById("stats-title").textContent = "지금까지 " + total.toLocaleString() + "명이 테스트했어요";

    const listEl = document.getElementById("stats-list");
    const emptyEl = document.getElementById("stats-empty");
    listEl.innerHTML = "";

    if (!total) {
      emptyEl.style.display = "block";
      listEl.style.display = "none";
      return;
    }
    emptyEl.style.display = "none";
    listEl.style.display = "flex";

    const rows = Object.keys(TYPES).map((code) => ({
      code: code,
      count: stats[code] || 0,
      pct: total ? (((stats[code] || 0) / total) * 100) : 0
    })).sort((a, b) => b.count - a.count);

    rows.forEach((row) => {
      const div = document.createElement("div");
      div.className = "stats-row";
      const group = groupOf(row.code);
      div.innerHTML =
        '<span class="stats-code">' + row.code + '</span>' +
        '<div class="stats-bar-track"><div class="stats-bar-fill" style="width:' + row.pct.toFixed(1) + '%;background:' + GROUP_COLOR[group] + '"></div></div>' +
        '<span class="stats-pct">' + row.pct.toFixed(1) + '%</span>';
      listEl.appendChild(div);
    });
  }

  // ---------- 유형 목록 화면 ----------

  function renderTypesList() {
    const grid = document.getElementById("types-list");
    grid.innerHTML = "";
    Object.keys(TYPES).forEach((code) => {
      const t = TYPES[code];
      const chip = document.createElement("button");
      chip.className = "type-chip";
      chip.style.background = t.colorTheme;
      chip.innerHTML = '<span class="tc-code">' + t.code + '</span><span class="tc-nick">' + t.nickname + '</span>';
      chip.addEventListener("click", () => {
        previewMode = true;
        renderResult(code);
        document.getElementById("result-percent").textContent =
          (getPercentFor(code) ? (getPercentFor(code) + "% 사람들의 유형이에요 · ") : "") + "친구의 결과 미리보기예요";
        showScreen("screen-result");
      });
      grid.appendChild(chip);
    });
  }

  // ---------- 쿠키 배너 ----------

  function initCookieBanner() {
    if (localStorage.getItem(COOKIE_KEY)) return;
    document.getElementById("cookie-banner").classList.add("show");
  }

  // ---------- 이벤트 바인딩 ----------

  document.getElementById("btn-start").addEventListener("click", startTest);
  document.getElementById("btn-prev").addEventListener("click", goPrev);
  document.getElementById("btn-retry").addEventListener("click", startTest);

  document.getElementById("btn-goto-stats").addEventListener("click", () => { renderStats(); showScreen("screen-stats"); });
  document.getElementById("btn-view-stats").addEventListener("click", () => { renderStats(); showScreen("screen-stats"); });
  document.getElementById("btn-stats-back").addEventListener("click", () => showScreen(currentResultCode ? "screen-result" : "screen-intro"));

  document.getElementById("btn-goto-types").addEventListener("click", () => { renderTypesList(); showScreen("screen-types"); });
  document.getElementById("btn-types-back").addEventListener("click", () => showScreen("screen-intro"));

  document.getElementById("btn-save-image").addEventListener("click", saveImage);
  document.getElementById("btn-copy-link").addEventListener("click", copyLink);
  document.getElementById("btn-native-share").addEventListener("click", nativeShare);

  document.getElementById("btn-cookie-ok").addEventListener("click", () => {
    localStorage.setItem(COOKIE_KEY, "1");
    document.getElementById("cookie-banner").classList.remove("show");
  });

  initCookieBanner();
})();
