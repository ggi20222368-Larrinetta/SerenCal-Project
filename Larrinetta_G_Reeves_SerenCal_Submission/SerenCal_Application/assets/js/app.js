/**
 * SerenCal — client validation, live feedback, and AJAX (fetch) to api/calculate.php
 */
(function () {
  "use strict";

  var form = document.getElementById("serencal-form");
  if (!form) return;

  var unitsMetric = document.getElementById("units-metric");
  var unitsImperial = document.getElementById("units-imperial");
  var heightMetricRow = document.getElementById("height-metric-row");
  var heightImperialRow = document.getElementById("height-imperial-row");
  var weightMetricWrap = document.getElementById("weight-metric-wrap");
  var weightImperialWrap = document.getElementById("weight-imperial-wrap");

  var ageInput = document.getElementById("age");
  var heightCmInput = document.getElementById("height-cm");
  var heightFtInput = document.getElementById("height-ft");
  var heightInInput = document.getElementById("height-in");
  var weightKgInput = document.getElementById("weight-kg");
  var weightLbInput = document.getElementById("weight-lb");
  var activitySelect = document.getElementById("activity");
  var goalSelect = document.getElementById("goal");

  var activityInsight = document.getElementById("activity-insight");
  var goalInsight = document.getElementById("goal-insight");
  var readinessBar = document.getElementById("readiness-bar");
  var readinessPct = document.getElementById("readiness-pct");
  var readinessLabel = document.getElementById("readiness-label");
  var readinessProgress = document.getElementById("readiness-progress");

  var btnCalculate = document.getElementById("btn-calculate");
  var btnSpinner = document.getElementById("btn-spinner");
  var btnReset = document.getElementById("btn-reset");

  var resultsPlaceholder = document.getElementById("results-placeholder");
  var resultsLoading = document.getElementById("results-loading");
  var resultsPanel = document.getElementById("results-panel");
  var globalError = document.getElementById("global-error");

  var outBmr = document.getElementById("out-bmr");
  var outTdee = document.getElementById("out-tdee");
  var outTarget = document.getElementById("out-target");
  var outFactor = document.getElementById("out-factor");
  var outNote = document.getElementById("out-note");

  var outInsights = document.getElementById("out-insights");
  var outInsightsHeadline = document.getElementById("out-insights-headline");
  var outDelta = document.getElementById("out-delta");
  var outWeekly = document.getElementById("out-weekly");
  var outBmi = document.getElementById("out-bmi");
  var outTips = document.getElementById("out-tips");

  var ACTIVITY_HINTS = {
    "": "Choose the level that best matches a typical week — you can change it anytime.",
    sedentary: "Mostly sitting or resting — desk work, short walks. Multiplier 1.2 on your BMR.",
    light: "Light workouts or walking a few times a week. Multiplier 1.375.",
    moderate: "Regular movement or training most days. Multiplier 1.55.",
    active: "Hard training most days or long active sessions. Multiplier 1.725.",
    very_active: "Daily intense training or a very physical job. Multiplier 1.9.",
  };

  var GOAL_HINTS = {
    maintain: "Keeps calories close to your estimated TDEE — a steady baseline.",
    lose_mild: "A gentle daily deficit — sustainable for many routines.",
    lose_moderate: "A stronger deficit — only if it feels realistic for you long term.",
    gain_mild: "A modest surplus to support gradual weight gain with training.",
    gain_moderate: "A larger surplus — useful mainly with structured strength work.",
  };

  var readinessTimer = null;
  var scrollAnimRaf = null;

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function cancelSmoothScroll() {
    if (scrollAnimRaf != null) {
      window.cancelAnimationFrame(scrollAnimRaf);
      scrollAnimRaf = null;
    }
  }

  /** Ease for slow scroll (smooth start and end). */
  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  /**
   * Scrolls the window slowly so `el` lands near the top (scroll up or down as needed).
   * @param {HTMLElement} el
   * @param {number} durationMs
   * @param {number} offsetTop gap below the top of the viewport (px)
   */
  function scrollToResultsSlow(el, durationMs, offsetTop) {
    cancelSmoothScroll();
    if (!el) return;
    if (prefersReducedMotion()) {
      el.scrollIntoView({ behavior: "auto", block: "start" });
      return;
    }
    durationMs = durationMs || 1300;
    offsetTop = typeof offsetTop === "number" ? offsetTop : 76;
    var startY = window.scrollY;
    var rect = el.getBoundingClientRect();
    var targetY = rect.top + startY - offsetTop;
    var maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    targetY = Math.max(0, Math.min(targetY, maxY));
    var dist = targetY - startY;
    if (Math.abs(dist) < 18) return;
    var t0 = performance.now();
    function step(now) {
      var u = Math.min(1, (now - t0) / durationMs);
      window.scrollTo(0, startY + dist * easeInOutCubic(u));
      if (u < 1) scrollAnimRaf = window.requestAnimationFrame(step);
      else scrollAnimRaf = null;
    }
    scrollAnimRaf = window.requestAnimationFrame(step);
  }

  function isMetric() {
    return unitsMetric && unitsMetric.checked;
  }

  function setUnitUI() {
    var metric = isMetric();
    if (heightMetricRow) heightMetricRow.classList.toggle("d-none", !metric);
    if (heightImperialRow) heightImperialRow.classList.toggle("d-none", metric);
    if (weightMetricWrap) weightMetricWrap.classList.toggle("d-none", !metric);
    if (weightImperialWrap) weightImperialWrap.classList.toggle("d-none", metric);

    if (heightCmInput) {
      heightCmInput.required = metric;
      if (!metric) heightCmInput.removeAttribute("required");
    }
    if (heightFtInput) {
      heightFtInput.required = !metric;
      if (metric) heightFtInput.removeAttribute("required");
    }
    if (heightInInput) {
      heightInInput.required = !metric;
      if (metric) heightInInput.removeAttribute("required");
    }
    if (weightKgInput) {
      weightKgInput.required = metric;
      if (!metric) weightKgInput.removeAttribute("required");
    }
    if (weightLbInput) {
      weightLbInput.required = !metric;
      if (metric) weightLbInput.removeAttribute("required");
    }
    scheduleReadiness();
  }

  function ftInToCm(ft, inch) {
    var totalIn = ft * 12 + inch;
    return totalIn * 2.54;
  }

  function lbToKg(lb) {
    return lb * 0.45359237;
  }

  function getPayload() {
    var genderEl = form.querySelector('input[name="gender"]:checked');
    var gender = genderEl ? genderEl.value : "";

    var age = ageInput ? parseInt(String(ageInput.value).trim(), 10) : NaN;

    var heightCm;
    var weightKg;

    if (isMetric()) {
      heightCm = heightCmInput ? parseFloat(String(heightCmInput.value).trim()) : NaN;
      weightKg = weightKgInput ? parseFloat(String(weightKgInput.value).trim()) : NaN;
    } else {
      var ft = heightFtInput ? parseFloat(String(heightFtInput.value).trim()) : NaN;
      var inchRaw = heightInInput ? String(heightInInput.value).trim() : "";
      var inch = inchRaw === "" ? 0 : parseFloat(inchRaw);
      if (!isNaN(ft) && !isNaN(inch)) {
        heightCm = ftInToCm(ft, inch);
      } else {
        heightCm = NaN;
      }
      var lb = weightLbInput ? parseFloat(String(weightLbInput.value).trim()) : NaN;
      weightKg = isNaN(lb) ? NaN : lbToKg(lb);
    }

    var activity = activitySelect ? activitySelect.value : "";
    var goal = goalSelect ? goalSelect.value : "maintain";

    return {
      gender: gender,
      age: age,
      heightCm: heightCm,
      weightKg: weightKg,
      activity: activity,
      goal: goal,
    };
  }

  function stepCompleteGender(payload) {
    return !!payload.gender;
  }

  function stepCompleteAge(payload) {
    return !isNaN(payload.age) && payload.age >= 13 && payload.age <= 120;
  }

  function stepCompleteHeight(payload) {
    return !isNaN(payload.heightCm) && payload.heightCm >= 80 && payload.heightCm <= 250;
  }

  function stepCompleteWeight(payload) {
    return !isNaN(payload.weightKg) && payload.weightKg >= 25 && payload.weightKg <= 300;
  }

  function stepCompleteActivity(payload) {
    return !!payload.activity;
  }

  function updateReadiness() {
    var p = getPayload();
    var steps = [
      stepCompleteGender(p),
      stepCompleteAge(p),
      stepCompleteHeight(p),
      stepCompleteWeight(p),
      stepCompleteActivity(p),
    ];
    var done = steps.filter(Boolean).length;
    var pct = Math.round((done / steps.length) * 100);

    if (readinessBar) readinessBar.style.width = pct + "%";
    if (readinessPct) readinessPct.textContent = pct + "%";
    if (readinessProgress) readinessProgress.setAttribute("aria-valuenow", String(pct));

    if (readinessLabel) {
      if (pct === 0) readinessLabel.textContent = "Start with units, gender, and age.";
      else if (pct < 40) readinessLabel.textContent = "Good start — height and weight next.";
      else if (pct < 80) readinessLabel.textContent = "Almost there — activity level unlocks the math.";
      else if (pct < 100) readinessLabel.textContent = "One more field…";
      else readinessLabel.textContent = "Ready — tap Calculate whenever you like.";
    }
  }

  function scheduleReadiness() {
    if (readinessTimer) window.clearTimeout(readinessTimer);
    readinessTimer = window.setTimeout(updateReadiness, 80);
  }

  function updateActivityInsight() {
    if (!activityInsight || !activitySelect) return;
    var v = activitySelect.value;
    activityInsight.textContent = ACTIVITY_HINTS[v] || ACTIVITY_HINTS[""];
  }

  function updateGoalInsight() {
    if (!goalInsight || !goalSelect) return;
    var g = goalSelect.value;
    goalInsight.textContent = GOAL_HINTS[g] || "";
  }

  function clearFieldErrors() {
    var fields = ["gender", "age", "heightCm", "heightFt", "heightIn", "weightKg", "weightLb", "activity", "goal"];
    fields.forEach(function (key) {
      var el = document.getElementById("error-" + key);
      if (el) {
        el.textContent = "";
        el.style.display = "none";
      }
    });
    [ageInput, heightCmInput, heightFtInput, heightInInput, weightKgInput, weightLbInput, activitySelect, goalSelect].forEach(function (inp) {
      if (inp) inp.classList.remove("is-invalid");
    });
    form.querySelectorAll('input[name="gender"]').forEach(function (g) {
      g.classList.remove("is-invalid");
    });
    if (globalError) {
      globalError.classList.add("d-none");
      globalError.textContent = "";
    }
  }

  function showFieldError(field, message) {
    var errId = "error-" + field;
    var errEl = document.getElementById(errId);
    if (errEl) {
      errEl.textContent = message;
      errEl.style.display = "block";
    }
    if (field === "gender") {
      form.querySelectorAll('input[name="gender"]').forEach(function (g) {
        g.classList.add("is-invalid");
      });
    } else if (field === "age" && ageInput) ageInput.classList.add("is-invalid");
    else if (field === "heightCm" && heightCmInput) heightCmInput.classList.add("is-invalid");
    else if (field === "heightFt" && heightFtInput) heightFtInput.classList.add("is-invalid");
    else if (field === "heightIn" && heightInInput) heightInInput.classList.add("is-invalid");
    else if (field === "weightKg" && weightKgInput) weightKgInput.classList.add("is-invalid");
    else if (field === "weightLb" && weightLbInput) weightLbInput.classList.add("is-invalid");
    else if (field === "activity" && activitySelect) activitySelect.classList.add("is-invalid");
    else if (field === "goal" && goalSelect) goalSelect.classList.add("is-invalid");
  }

  function validateClient(payload) {
    var errs = {};
    if (!payload.gender) errs.gender = "Please select your gender.";
    if (isNaN(payload.age) || payload.age < 13 || payload.age > 120) {
      errs.age = "Enter an age between 13 and 120.";
    }
    if (isNaN(payload.heightCm) || payload.heightCm < 80 || payload.heightCm > 250) {
      if (isMetric()) {
        errs.heightCm = "Height must be between 80 and 250 cm.";
      } else {
        if (isNaN(payload.heightCm)) {
          errs.heightFt = "Enter feet and inches.";
          errs.heightIn = "Enter feet and inches.";
        } else {
          errs.heightFt = "Combined height must be roughly 2′7″ to 8′2″.";
          errs.heightIn = "Combined height must be roughly 2′7″ to 8′2″.";
        }
      }
    }
    if (isNaN(payload.weightKg) || payload.weightKg < 25 || payload.weightKg > 300) {
      if (isMetric()) {
        errs.weightKg = "Weight must be between 25 and 300 kg.";
      } else {
        errs.weightLb = "Weight must be roughly between 55 and 660 lb.";
      }
    }
    if (!payload.activity) errs.activity = "Please choose an activity level.";
    return errs;
  }

  function setLoading(loading) {
    if (btnCalculate) btnCalculate.disabled = loading;
    if (btnSpinner) btnSpinner.classList.toggle("d-none", !loading);
    var loadingText = document.getElementById("btn-loading-text");
    if (loadingText) loadingText.classList.toggle("visually-hidden", !loading);
    if (form) {
      if (loading) form.setAttribute("aria-busy", "true");
      else form.removeAttribute("aria-busy");
    }
  }

  function setResultsIdle() {
    cancelSmoothScroll();
    if (resultsLoading) resultsLoading.classList.add("d-none");
    if (resultsPlaceholder) resultsPlaceholder.classList.remove("d-none");
    if (resultsPanel) {
      resultsPanel.classList.add("d-none");
      var card = resultsPanel.querySelector(".serencal-results-card");
      if (card) card.classList.remove("is-highlighted");
      var dl = resultsPanel.querySelector(".serencal-results-dl");
      if (dl) dl.classList.remove("serencal-results-dl--live");
    }
    if (outInsights) outInsights.classList.remove("serencal-insights--shown");
    if (outNote) outNote.classList.remove("serencal-note-fade--shown");
  }

  function setResultsBusy() {
    if (resultsPlaceholder) resultsPlaceholder.classList.add("d-none");
    if (resultsPanel) resultsPanel.classList.add("d-none");
    if (resultsLoading) resultsLoading.classList.remove("d-none");
  }

  function animateCount(el, endVal, suffix, durationMs) {
    suffix = suffix || "";
    if (!el) return;
    if (prefersReducedMotion()) {
      el.textContent = endVal.toLocaleString() + suffix;
      return;
    }
    var startVal = Math.max(0, Math.round(endVal * 0.72));
    var startTime = null;
    function tick(ts) {
      if (startTime === null) startTime = ts;
      var t = Math.min(1, (ts - startTime) / durationMs);
      var eased = 1 - Math.pow(1 - t, 3);
      var cur = Math.round(startVal + (endVal - startVal) * eased);
      el.textContent = cur.toLocaleString() + suffix;
      if (t < 1) window.requestAnimationFrame(tick);
      else el.textContent = endVal.toLocaleString() + suffix;
    }
    window.requestAnimationFrame(tick);
  }

  function escapeHtml(text) {
    var div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  function formatDeltaLine(delta) {
    if (delta === 0) {
      return "Aligned with maintenance (about \u00b10 kcal vs TDEE per day).";
    }
    var abs = Math.abs(delta);
    if (delta > 0) {
      return "+" + abs.toLocaleString() + " kcal/day above your estimated TDEE.";
    }
    return "\u2212" + abs.toLocaleString() + " kcal/day below your estimated TDEE.";
  }

  function formatWeeklyLine(weekly, delta) {
    if (!weekly && weekly !== 0) return "\u2014";
    if (delta === 0) {
      return "If every day matched TDEE, the week would stay balanced — real life wiggles are normal.";
    }
    var abs = Math.abs(weekly);
    var dir = weekly < 0 ? "under" : "over";
    return (
      "If you averaged this target daily, that stacks to about " +
      abs.toLocaleString() +
      " kcal " +
      dir +
      " maintenance across 7 days (energy math only — not a weight promise)."
    );
  }

  function renderInsights(data) {
    if (!outInsights) return;
    var ins = data.insights;
    if (!ins || typeof ins.headline !== "string") {
      outInsights.classList.add("d-none");
      outInsights.classList.remove("serencal-insights--shown");
      if (outTips) outTips.innerHTML = "";
      return;
    }
    outInsights.classList.remove("d-none");
    outInsights.classList.remove("serencal-insights--shown");
    if (outInsightsHeadline) outInsightsHeadline.textContent = ins.headline;
    if (outDelta) outDelta.textContent = formatDeltaLine(ins.deltaVersusMaintenance || 0);
    if (outWeekly) outWeekly.textContent = formatWeeklyLine(ins.weeklyVersusTdee, ins.deltaVersusMaintenance || 0);
    if (outBmi) {
      var bmiNum = typeof ins.bmi === "number" ? ins.bmi : parseFloat(String(ins.bmi));
      if (!isNaN(bmiNum)) {
        outBmi.textContent = bmiNum.toFixed(1) + " — " + (ins.bmiCategory || "");
      } else {
        outBmi.textContent = "\u2014";
      }
    }
    if (outTips) {
      outTips.innerHTML = "";
      var tips = Array.isArray(ins.tips) ? ins.tips : [];
      var tipDelayStep = prefersReducedMotion() ? 0 : 0.12;
      var tipBaseDelay = prefersReducedMotion() ? 0 : 0.92;
      tips.forEach(function (tip, i) {
        var li = document.createElement("li");
        li.className = "serencal-tip-item";
        li.style.animationDelay = prefersReducedMotion() ? "0ms" : tipBaseDelay + i * tipDelayStep + "s";
        li.innerHTML = '<span class="serencal-tip-mark" aria-hidden="true"></span><span class="serencal-tip-text">' + escapeHtml(tip) + "</span>";
        outTips.appendChild(li);
      });
    }
  }

  function scheduleInsightsReveal() {
    if (!outInsights || outInsights.classList.contains("d-none")) return;
    if (prefersReducedMotion()) {
      outInsights.classList.add("serencal-insights--shown");
      return;
    }
    window.requestAnimationFrame(function () {
      window.requestAnimationFrame(function () {
        window.setTimeout(function () {
          outInsights.classList.add("serencal-insights--shown");
        }, 920);
      });
    });
  }

  function scheduleNoteReveal() {
    if (!outNote) return;
    if (prefersReducedMotion()) {
      outNote.classList.add("serencal-note-fade--shown");
      return;
    }
    window.requestAnimationFrame(function () {
      window.setTimeout(function () {
        outNote.classList.add("serencal-note-fade--shown");
      }, 1080);
    });
  }

  function showResults(data) {
    cancelSmoothScroll();

    if (resultsLoading) resultsLoading.classList.add("d-none");
    if (resultsPlaceholder) resultsPlaceholder.classList.add("d-none");
    if (resultsPanel) resultsPanel.classList.remove("d-none");

    var card = resultsPanel && resultsPanel.querySelector(".serencal-results-card");
    var resultsDl = resultsPanel && resultsPanel.querySelector(".serencal-results-dl");

    if (resultsDl) {
      resultsDl.classList.remove("serencal-results-dl--live");
      resultsDl.querySelectorAll(".serencal-dl-pair").forEach(function (pair, i) {
        pair.style.setProperty("--stagger", String(i));
      });
    }

    if (outInsights) outInsights.classList.remove("serencal-insights--shown");
    if (outNote) outNote.classList.remove("serencal-note-fade--shown");

    if (card) {
      card.classList.remove("is-highlighted");
      void card.offsetWidth;
      card.classList.add("is-highlighted");
    }

    if (outFactor) outFactor.textContent = "\u2014";
    if (outNote) {
      outNote.textContent =
        (data.goalNote || "") +
        " " +
        (data.disclaimer || "") +
        " Individual needs vary with genetics, hormones, medications, and more.";
    }

    if (outBmr) outBmr.textContent = "\u2014";
    if (outTdee) outTdee.textContent = "\u2014";
    if (outTarget) outTarget.textContent = "\u2014";

    var reduced = prefersReducedMotion();
    var dur = reduced ? 0 : 1050;
    var delayTdee = reduced ? 0 : 240;
    var delayTarget = reduced ? 0 : 500;
    var delayFactor = reduced ? 0 : 780;

    animateCount(outBmr, data.bmr, " kcal/day", dur);
    window.setTimeout(function () {
      animateCount(outTdee, data.tdee, " kcal/day", dur);
    }, delayTdee);
    window.setTimeout(function () {
      animateCount(outTarget, data.targetCalories, " kcal/day", reduced ? 0 : dur + 180);
    }, delayTarget);
    window.setTimeout(function () {
      if (outFactor) outFactor.textContent = data.activityLabel || String(data.activityFactor);
    }, delayFactor);

    if (resultsDl) {
      if (reduced) {
        resultsDl.classList.add("serencal-results-dl--live");
      } else {
        window.requestAnimationFrame(function () {
          window.requestAnimationFrame(function () {
            resultsDl.classList.add("serencal-results-dl--live");
          });
        });
      }
    }

    renderInsights(data);
    scheduleInsightsReveal();
    scheduleNoteReveal();

    if (resultsPanel) {
      if (reduced) {
        window.setTimeout(function () {
          resultsPanel.scrollIntoView({ behavior: "auto", block: "start" });
        }, 0);
      } else {
        window.setTimeout(function () {
          scrollToResultsSlow(resultsPanel, 1400, 72);
        }, 200);
      }
    }
  }

  if (unitsMetric) unitsMetric.addEventListener("change", setUnitUI);
  if (unitsImperial) unitsImperial.addEventListener("change", setUnitUI);
  setUnitUI();

  if (activitySelect) activitySelect.addEventListener("focus", updateActivityInsight);
  if (goalSelect) goalSelect.addEventListener("focus", updateGoalInsight);
  updateActivityInsight();
  updateGoalInsight();

  var interactiveInputs = form.querySelectorAll("input, select");
  interactiveInputs.forEach(function (node) {
    node.addEventListener("input", scheduleReadiness);
    node.addEventListener("change", function () {
      scheduleReadiness();
      updateActivityInsight();
      updateGoalInsight();
    });
  });
  updateReadiness();

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    clearFieldErrors();
    cancelSmoothScroll();

    var payload = getPayload();
    var clientErrs = validateClient(payload);
    var keys = Object.keys(clientErrs);
    if (keys.length) {
      setResultsIdle();
      form.classList.add("serencal-form-shake");
      window.setTimeout(function () {
        form.classList.remove("serencal-form-shake");
      }, 480);
      keys.forEach(function (k) {
        showFieldError(k, clientErrs[k]);
      });
      return;
    }

    var body = {
      gender: payload.gender,
      age: payload.age,
      heightCm: Math.round(payload.heightCm * 100) / 100,
      weightKg: Math.round(payload.weightKg * 100) / 100,
      activity: payload.activity,
      goal: payload.goal,
    };

    setResultsBusy();
    setLoading(true);

    fetch("api/calculate.php", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    })
      .then(function (res) {
        return res.json().then(function (data) {
          return { status: res.status, data: data };
        });
      })
      .then(function (result) {
        if (result.data && result.data.ok) {
          showResults(result.data);
          return;
        }
        setResultsIdle();
        if (result.data && result.data.errors) {
          var errs = result.data.errors;
          Object.keys(errs).forEach(function (key) {
            if (key === "_global") {
              if (globalError) {
                globalError.textContent = errs[key];
                globalError.classList.remove("d-none");
              }
            } else {
              showFieldError(key, errs[key]);
            }
          });
          return;
        }
        if (globalError) {
          globalError.textContent = "Something went wrong. Please try again.";
          globalError.classList.remove("d-none");
        }
      })
      .catch(function () {
        setResultsIdle();
        if (globalError) {
          globalError.textContent =
            "Could not reach the server. Run the site from a local PHP server (e.g. php -S localhost:8080 in the project folder) so the calculator can respond.";
          globalError.classList.remove("d-none");
        }
      })
      .finally(function () {
        setLoading(false);
      });
  });

  if (btnReset) {
    btnReset.addEventListener("click", function () {
      window.setTimeout(function () {
        clearFieldErrors();
        setResultsIdle();
        setUnitUI();
        updateActivityInsight();
        updateGoalInsight();
        updateReadiness();
      }, 0);
    });
  }
})();
