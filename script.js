/* ==========================================================================
   BunkBuddy — Smart Student Attendance Calculator
   Modular Vanilla JavaScript:
     1. Configuration & Constants
     2. Pure Attendance Calculation Logic
     3. Input Validation Logic
     4. Storage Helpers
     5. DOM Formatting & Animation Helpers
     6. UI Renderers (Main Calculator & Multi-Subject Tracker)
     7. Event Wiring & Initialization
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     1. Configuration & Constants
     ------------------------------------------------------------------------ */
  const TARGET_PERCENTAGE = 75;
  const STORAGE_KEY = 'bunkbuddy_subjects_v1';
  const GAUGE_RADIUS = 90;
  const GAUGE_CIRCUMFERENCE = 2 * Math.PI * GAUGE_RADIUS;
  const WHOLE_NUMBER_PATTERN = /^-?\d+$/;

  const state = {
    subjects: [],
    currentValidCalc: null,
    displayedPercentage: 0,
    percentageAnimId: null,
    toastTimeoutId: null,
    isClearConfirmOpen: false,
  };

  /* ------------------------------------------------------------------------
     2. Pure Attendance Calculation Logic (Reusable)
     ------------------------------------------------------------------------ */

  /**
   * Calculates all attendance metrics against the 75% threshold.
   * Uses exact integer cross-multiplication (4 * attended vs 3 * total)
   * to avoid floating-point rounding drift at the 75% boundary.
   *
   * @param {number} attended - Whole number of classes attended (0 <= attended <= total)
   * @param {number} total - Whole number of classes held (total > 0)
   * @returns {object} Complete attendance calculation result
   */
  function calculateAttendance(attended, total) {
    const percentage = (attended / total) * 100;
    const missed = total - attended;
    const lhs = 4 * attended;
    const rhs = 3 * total;

    if (lhs > rhs) {
      // Formula: Math.floor((4 * attended / 3) - total)
      const safeToMiss = Math.floor((4 * attended) / 3 - total);
      const projectedAfterSafe = (attended / (total + safeToMiss)) * 100;
      const projectedIfOneMore = (attended / (total + safeToMiss + 1)) * 100;

      return {
        attended,
        total,
        missed,
        percentage,
        status: 'safe',
        safeToMiss,
        classesNeeded: 0,
        projectedPercentage: projectedAfterSafe,
        dropPercentage: projectedIfOneMore,
        message:
          safeToMiss === 0
            ? 'You are just above 75%, so you cannot safely miss another class.'
            : `You can safely miss ${safeToMiss} additional ${pluralize(safeToMiss, 'class', 'classes')}.`,
        detail:
          safeToMiss === 0
            ? `Missing the next class drops you to ${formatPercent(projectedIfOneMore)} (${attended}/${total + 1}).`
            : `Missing ${safeToMiss} keeps you at ${formatPercent(projectedAfterSafe)} (${attended}/${total + safeToMiss}). Missing ${safeToMiss + 1} drops you to ${formatPercent(projectedIfOneMore)}.`,
      };
    }

    if (lhs === rhs) {
      const projectedIfMissOne = (attended / (total + 1)) * 100;

      return {
        attended,
        total,
        missed,
        percentage: 75,
        status: 'exact',
        safeToMiss: 0,
        classesNeeded: 0,
        projectedPercentage: 75,
        dropPercentage: projectedIfMissOne,
        message: '0 safe additional missed classes — you are right at 75%.',
        detail: `Attend your next class to build a cushion. Missing 1 class drops you to ${formatPercent(projectedIfMissOne)} (${attended}/${total + 1}).`,
      };
    }

    // Formula: (3 * total) - (4 * attended)
    const classesNeeded = 3 * total - 4 * attended;
    const projectedAfterRecovery = ((attended + classesNeeded) / (total + classesNeeded)) * 100;

    return {
      attended,
      total,
      missed,
      percentage,
      status: 'danger',
      safeToMiss: 0,
      classesNeeded,
      projectedPercentage: projectedAfterRecovery,
      dropPercentage: null,
      message: `Attend the next ${classesNeeded} consecutive ${pluralize(classesNeeded, 'class', 'classes')} to reach 75%.`,
      detail: `Attending ${classesNeeded} in a row brings you to ${formatPercent(projectedAfterRecovery)} (${attended + classesNeeded}/${total + classesNeeded}).`,
    };
  }

  /**
   * Computes combined attendance from the sum of all subjects' classes
   * (never an unweighted average of individual percentages).
   *
   * @param {Array<{attended: number, total: number}>} subjects
   * @returns {object|null}
   */
  function calculateCombinedAttendance(subjects) {
    if (!subjects.length) {
      return null;
    }

    const totals = subjects.reduce(
      (acc, subject) => ({
        attended: acc.attended + subject.attended,
        total: acc.total + subject.total,
      }),
      { attended: 0, total: 0 }
    );

    if (totals.total <= 0) {
      return null;
    }

    return calculateAttendance(totals.attended, totals.total);
  }

  /* ------------------------------------------------------------------------
     3. Input Validation Logic
     ------------------------------------------------------------------------ */

  /**
   * Validates a single whole-number class input string.
   * Rejects empty values, decimals, non-numeric input, and negative numbers.
   */
  function validateWholeNumberField(rawValue, label) {
    const trimmed = String(rawValue).trim();

    if (trimmed === '') {
      return { valid: false, value: null, error: `Please enter ${label.toLowerCase()}.` };
    }

    if (!WHOLE_NUMBER_PATTERN.test(trimmed)) {
      if (/[.,]/.test(trimmed) && /^-?\d+[.,]\d*$/.test(trimmed)) {
        return {
          valid: false,
          value: null,
          error: `${label} must be a whole number (no decimals).`,
        };
      }
      return {
        valid: false,
        value: null,
        error: `Please enter a valid whole number for ${label.toLowerCase()}.`,
      };
    }

    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed)) {
      return {
        valid: false,
        value: null,
        error: `${label} is too large. Enter a realistic whole number.`,
      };
    }

    if (parsed < 0) {
      return {
        valid: false,
        value: null,
        error: `${label} cannot be negative.`,
      };
    }

    return { valid: true, value: parsed, error: '' };
  }

  /**
   * Validates a pair of (total, attended) class counts together.
   */
  function validateAttendancePair(totalRaw, attendedRaw) {
    const totalCheck = validateWholeNumberField(totalRaw, 'Total classes held');
    const attendedCheck = validateWholeNumberField(attendedRaw, 'Classes attended');

    let totalError = totalCheck.error;
    let attendedError = attendedCheck.error;
    let formError = '';

    if (totalCheck.valid && totalCheck.value === 0) {
      totalError = 'Total classes held must be greater than 0.';
    }

    if (totalCheck.valid && totalCheck.value > 0 && attendedCheck.valid) {
      if (attendedCheck.value > totalCheck.value) {
        attendedError = 'Classes attended cannot exceed total classes held.';
        formError = `You entered ${attendedCheck.value} attended out of ${totalCheck.value} held. Attended classes must be ${totalCheck.value} or fewer.`;
      }
    }

    const valid = !totalError && !attendedError && !formError;

    return {
      valid,
      total: valid ? totalCheck.value : null,
      attended: valid ? attendedCheck.value : null,
      errors: {
        total: totalError,
        attended: attendedError,
        form: formError,
      },
    };
  }

  /**
   * Validates a new subject entry for the multi-subject tracker.
   */
  function validateSubjectInput(nameRaw, totalRaw, attendedRaw) {
    const name = String(nameRaw).trim();
    const nameError = name === '' ? 'Please enter a subject name.' : '';
    const pairResult = validateAttendancePair(totalRaw, attendedRaw);

    return {
      valid: !nameError && pairResult.valid,
      name,
      total: pairResult.total,
      attended: pairResult.attended,
      errors: {
        name: nameError,
        total: pairResult.errors.total,
        attended: pairResult.errors.attended,
        form: pairResult.errors.form,
      },
    };
  }

  /* ------------------------------------------------------------------------
     4. Storage Helpers
     ------------------------------------------------------------------------ */

  function loadSubjects() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];

      return parsed.filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          item.name.trim() !== '' &&
          Number.isInteger(item.total) &&
          item.total > 0 &&
          Number.isInteger(item.attended) &&
          item.attended >= 0 &&
          item.attended <= item.total
      );
    } catch {
      return [];
    }
  }

  function saveSubjects(subjects) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(subjects));
    } catch {
      // Ignore storage quota or private-mode restrictions gracefully
    }
  }

  /* ------------------------------------------------------------------------
     5. Formatting & Animation Helpers
     ------------------------------------------------------------------------ */

  function pluralize(count, singular, plural) {
    return count === 1 ? singular : plural;
  }

  function formatPercent(value) {
    const rounded = Math.round(value * 10) / 10;
    return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}%`;
  }

  function generateId() {
    return `subj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function animatePercentage(element, targetValue, onFrameText) {
    if (state.percentageAnimId !== null) {
      window.cancelAnimationFrame(state.percentageAnimId);
      state.percentageAnimId = null;
    }

    const startValue = state.displayedPercentage;
    const duration = 520;
    const startTime = performance.now();

    function step(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startValue + (targetValue - startValue) * eased;

      state.displayedPercentage = current;
      const text = formatPercent(current);
      element.textContent = text;
      if (onFrameText) onFrameText(text);

      if (progress < 1) {
        state.percentageAnimId = window.requestAnimationFrame(step);
      } else {
        state.displayedPercentage = targetValue;
        const finalText = formatPercent(targetValue);
        element.textContent = finalText;
        if (onFrameText) onFrameText(finalText);
        state.percentageAnimId = null;
      }
    }

    state.percentageAnimId = window.requestAnimationFrame(step);
  }

  function showToast(message) {
    if (!dom.toast) return;
    if (state.toastTimeoutId) {
      window.clearTimeout(state.toastTimeoutId);
    }
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    state.toastTimeoutId = window.setTimeout(() => {
      dom.toast.hidden = true;
      state.toastTimeoutId = null;
    }, 2600);
  }

  function setFieldError(inputEl, errorEl, message) {
    errorEl.textContent = message;
    inputEl.classList.toggle('is-invalid', Boolean(message));
    inputEl.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function setFormAlert(alertEl, message) {
    alertEl.textContent = message;
    alertEl.hidden = !message;
  }

  function getStatusMeta(status) {
    if (status === 'safe') {
      return {
        badgeClass: 'status-badge--safe',
        badgeText: 'Safe Zone',
        eyebrow: 'Above 75% target',
        gaugeLabel: 'On Track',
        textClass: 'text-lime',
      };
    }
    if (status === 'exact') {
      return {
        badgeClass: 'status-badge--exact',
        badgeText: 'On Target',
        eyebrow: 'Exactly at 75%',
        gaugeLabel: 'No Buffer',
        textClass: 'text-amber',
      };
    }
    return {
      badgeClass: 'status-badge--danger',
      badgeText: 'Below 75%',
      eyebrow: 'Recovery Needed',
      gaugeLabel: 'Action Needed',
      textClass: 'text-danger',
    };
  }

  /* ------------------------------------------------------------------------
     6. DOM Element Cache & Renderers
     ------------------------------------------------------------------------ */

  const dom = {
    // Nav
    navToggle: document.getElementById('navToggle'),
    navLinks: document.getElementById('navLinks'),

    // Main calculator form
    calculatorForm: document.getElementById('calculatorForm'),
    totalInput: document.getElementById('totalClasses'),
    attendedInput: document.getElementById('attendedClasses'),
    totalError: document.getElementById('totalClassesError'),
    attendedError: document.getElementById('attendedClassesError'),
    calculatorFormAlert: document.getElementById('calculatorFormAlert'),
    resetBtn: document.getElementById('resetBtn'),
    presetChips: document.querySelectorAll('.preset-chip'),

    // Main result panel
    resultCard: document.getElementById('resultCard'),
    statusBadge: document.getElementById('statusBadge'),
    gauge: document.getElementById('attendanceGauge'),
    gaugeProgress: document.getElementById('gaugeProgress'),
    percentageValue: document.getElementById('percentageValue'),
    percentageLabel: document.getElementById('percentageLabel'),
    verdictBox: document.getElementById('verdictBox'),
    verdictEyebrow: document.getElementById('verdictEyebrow'),
    verdictHeadline: document.getElementById('verdictHeadline'),
    verdictDetail: document.getElementById('verdictDetail'),
    linearProgressBar: document.getElementById('linearProgressBar'),
    linearFill: document.getElementById('linearFill'),
    statPercentage: document.getElementById('statPercentage'),
    statTotal: document.getElementById('statTotal'),
    statAttended: document.getElementById('statAttended'),
    statMissed: document.getElementById('statMissed'),
    resultFooter: document.getElementById('resultFooter'),
    quickSaveSubjectBtn: document.getElementById('quickSaveSubjectBtn'),

    // Subject tracker
    subjectForm: document.getElementById('subjectForm'),
    subjectNameInput: document.getElementById('subjectName'),
    subjectTotalInput: document.getElementById('subjectTotal'),
    subjectAttendedInput: document.getElementById('subjectAttended'),
    subjectNameError: document.getElementById('subjectNameError'),
    subjectTotalError: document.getElementById('subjectTotalError'),
    subjectAttendedError: document.getElementById('subjectAttendedError'),
    subjectFormAlert: document.getElementById('subjectFormAlert'),
    subjectsList: document.getElementById('subjectsList'),
    subjectsEmptyState: document.getElementById('subjectsEmptyState'),

    // Combined summary
    combinedCard: document.getElementById('combinedSummaryCard'),
    combinedPercent: document.getElementById('combinedPercent'),
    combinedStatusBadge: document.getElementById('combinedStatusBadge'),
    combinedMessage: document.getElementById('combinedMessage'),
    combinedCount: document.getElementById('combinedCount'),
    combinedTotal: document.getElementById('combinedTotal'),
    combinedAttended: document.getElementById('combinedAttended'),
    combinedMissed: document.getElementById('combinedMissed'),
    combinedFill: document.getElementById('combinedFill'),

    // Clear all controls
    clearAllBtn: document.getElementById('clearAllBtn'),
    clearConfirmStrip: document.getElementById('clearConfirmStrip'),
    confirmClearBtn: document.getElementById('confirmClearBtn'),
    cancelClearBtn: document.getElementById('cancelClearBtn'),

    // Toast
    toast: document.getElementById('toast'),
  };

  /**
   * Resets the result card to a calm, neutral state so invalid inputs
   * never display misleading numbers.
   */
  function renderIdleResult(reason = 'empty') {
    state.currentValidCalc = null;

    if (state.percentageAnimId !== null) {
      window.cancelAnimationFrame(state.percentageAnimId);
      state.percentageAnimId = null;
    }
    state.displayedPercentage = 0;

    dom.resultCard.classList.remove('state-safe', 'state-exact', 'state-danger');
    dom.statusBadge.className = 'status-badge status-badge--idle';
    dom.statusBadge.textContent = reason === 'invalid' ? 'Check Input' : 'Awaiting Input';

    dom.gauge.classList.remove('is-safe', 'is-exact', 'is-danger');
    dom.gauge.setAttribute('aria-label', 'Attendance percentage gauge with 75% target marker');
    dom.gaugeProgress.style.strokeDashoffset = String(GAUGE_CIRCUMFERENCE);
    dom.percentageValue.textContent = '--%';
    dom.percentageValue.className = 'gauge__value';
    dom.percentageLabel.textContent = reason === 'invalid' ? 'Fix errors' : 'Enter classes';

    dom.verdictBox.className = 'verdict-box verdict-box--idle';
    dom.verdictEyebrow.textContent = reason === 'invalid' ? 'Invalid Input' : 'Ready to calculate';
    dom.verdictHeadline.textContent =
      reason === 'invalid'
        ? 'Please fix the highlighted fields to view your attendance.'
        : 'Enter your total and attended classes to see your safe skip margin or recovery plan.';
    dom.verdictDetail.textContent =
      reason === 'invalid'
        ? 'BunkBuddy never shows partial or misleading calculations for invalid class counts.'
        : 'Results update automatically as you type, using the exact 75% attendance formula.';

    dom.linearFill.style.width = '0%';
    dom.linearFill.className = 'linear-meter__fill';
    dom.linearProgressBar.setAttribute('aria-valuenow', '0');

    dom.statPercentage.textContent = '--';
    dom.statPercentage.className = 'stat-tile__value';
    dom.statTotal.textContent = '--';
    dom.statAttended.textContent = '--';
    dom.statMissed.textContent = '--';

    dom.resultFooter.hidden = true;
  }

  /**
   * Renders valid calculation metrics into the main result dashboard.
   */
  function renderCalculationResult(calc) {
    state.currentValidCalc = calc;
    const meta = getStatusMeta(calc.status);

    dom.resultCard.classList.remove('state-safe', 'state-exact', 'state-danger');
    dom.resultCard.classList.add(`state-${calc.status}`);

    dom.statusBadge.className = `status-badge ${meta.badgeClass}`;
    dom.statusBadge.textContent = meta.badgeText;

    // Circular gauge
    const clampedPct = Math.max(0, Math.min(100, calc.percentage));
    const dashOffset = GAUGE_CIRCUMFERENCE * (1 - clampedPct / 100);
    dom.gauge.classList.remove('is-safe', 'is-exact', 'is-danger');
    dom.gauge.classList.add(`is-${calc.status}`);
    dom.gauge.setAttribute(
      'aria-label',
      `Current attendance ${formatPercent(calc.percentage)} with 75% target marker`
    );
    dom.gaugeProgress.style.strokeDashoffset = String(dashOffset);

    dom.percentageValue.className = `gauge__value ${meta.textClass}`;
    dom.percentageLabel.textContent = meta.gaugeLabel;

    // Animated percentage readout synced to gauge & stat tile
    animatePercentage(dom.percentageValue, calc.percentage, (text) => {
      dom.statPercentage.textContent = text;
    });

    // Verdict box with friendly transition
    dom.verdictBox.className = `verdict-box verdict-box--${calc.status}`;
    void dom.verdictBox.offsetWidth; // trigger reflow to replay micro-animation
    dom.verdictBox.classList.add('is-updating');
    dom.verdictEyebrow.textContent = meta.eyebrow;
    dom.verdictHeadline.textContent = calc.message;
    dom.verdictDetail.textContent = calc.detail;

    // Linear meter
    dom.linearFill.style.width = `${clampedPct}%`;
    dom.linearFill.className = `linear-meter__fill is-${calc.status}`;
    dom.linearProgressBar.setAttribute('aria-valuenow', String(Math.round(clampedPct * 10) / 10));

    // Stat tiles
    dom.statPercentage.className = `stat-tile__value ${meta.textClass}`;
    dom.statTotal.textContent = String(calc.total);
    dom.statAttended.textContent = String(calc.attended);
    dom.statMissed.textContent = String(calc.missed);

    dom.resultFooter.hidden = false;
  }

  function clearCalculatorErrors() {
    setFieldError(dom.totalInput, dom.totalError, '');
    setFieldError(dom.attendedInput, dom.attendedError, '');
    setFormAlert(dom.calculatorFormAlert, '');
  }

  /**
   * Evaluates the main calculator inputs.
   * When `showEmptyErrors` is false (live typing), empty untouched fields stay calm.
   */
  function evaluateCalculator({ showEmptyErrors = false } = {}) {
    const totalRaw = dom.totalInput.value;
    const attendedRaw = dom.attendedInput.value;
    const totalEmpty = totalRaw.trim() === '';
    const attendedEmpty = attendedRaw.trim() === '';

    if (totalEmpty && attendedEmpty && !showEmptyErrors) {
      clearCalculatorErrors();
      renderIdleResult('empty');
      return false;
    }

    const validation = validateAttendancePair(totalRaw, attendedRaw);

    if (!validation.valid) {
      // During live typing, don't scold an empty field until the user submits
      const totalErr = !showEmptyErrors && totalEmpty ? '' : validation.errors.total;
      const attendedErr = !showEmptyErrors && attendedEmpty ? '' : validation.errors.attended;

      setFieldError(dom.totalInput, dom.totalError, totalErr);
      setFieldError(dom.attendedInput, dom.attendedError, attendedErr);
      setFormAlert(dom.calculatorFormAlert, validation.errors.form);

      const hasVisibleError = Boolean(totalErr || attendedErr || validation.errors.form);
      renderIdleResult(hasVisibleError ? 'invalid' : 'empty');
      return false;
    }

    clearCalculatorErrors();
    const result = calculateAttendance(validation.attended, validation.total);
    renderCalculationResult(result);
    return true;
  }

  function resetCalculator() {
    dom.totalInput.value = '';
    dom.attendedInput.value = '';
    clearCalculatorErrors();
    renderIdleResult('empty');
    dom.totalInput.focus();
  }

  /**
   * Renders the overall combined summary card for all tracked subjects.
   */
  function renderCombinedSummary() {
    const count = state.subjects.length;
    dom.combinedCount.textContent = String(count);

    const combined = calculateCombinedAttendance(state.subjects);
    if (!combined) {
      dom.combinedCard.classList.remove('state-safe', 'state-exact', 'state-danger');
      dom.combinedPercent.textContent = '--%';
      dom.combinedPercent.className = 'combined-card__percent';
      dom.combinedStatusBadge.className = 'status-badge status-badge--idle';
      dom.combinedStatusBadge.textContent = 'No Subjects';
      dom.combinedMessage.textContent =
        'Add subjects below to see your true weighted attendance across all classes.';
      dom.combinedTotal.textContent = '0';
      dom.combinedAttended.textContent = '0';
      dom.combinedMissed.textContent = '0';
      dom.combinedFill.style.width = '0%';
      dom.combinedFill.className = 'linear-meter__fill';
      return;
    }

    const meta = getStatusMeta(combined.status);
    dom.combinedCard.classList.remove('state-safe', 'state-exact', 'state-danger');
    dom.combinedCard.classList.add(`state-${combined.status}`);

    dom.combinedPercent.textContent = formatPercent(combined.percentage);
    dom.combinedPercent.className = `combined-card__percent ${meta.textClass}`;

    dom.combinedStatusBadge.className = `status-badge ${meta.badgeClass}`;
    dom.combinedStatusBadge.textContent = meta.badgeText;

    dom.combinedMessage.textContent = combined.message;
    dom.combinedTotal.textContent = String(combined.total);
    dom.combinedAttended.textContent = String(combined.attended);
    dom.combinedMissed.textContent = String(combined.missed);

    dom.combinedFill.style.width = `${Math.max(0, Math.min(100, combined.percentage))}%`;
    dom.combinedFill.className = `linear-meter__fill is-${combined.status}`;
  }

  /**
   * Updates Clear All button & inline confirm strip visibility.
   */
  function renderClearAllControl() {
    const hasSubjects = state.subjects.length > 0;
    if (!hasSubjects) {
      state.isClearConfirmOpen = false;
    }
    dom.clearAllBtn.hidden = !hasSubjects || state.isClearConfirmOpen;
    dom.clearConfirmStrip.hidden = !hasSubjects || !state.isClearConfirmOpen;
  }

  /**
   * Builds a single subject card using safe DOM APIs (zero HTML string injection).
   */
  function createSubjectCard(subject) {
    const calc = calculateAttendance(subject.attended, subject.total);
    const meta = getStatusMeta(calc.status);

    const card = document.createElement('article');
    card.className = `subject-card subject-card--${calc.status}`;
    card.dataset.subjectId = subject.id;

    // Top row
    const top = document.createElement('div');
    top.className = 'subject-card__top';

    const info = document.createElement('div');
    const nameEl = document.createElement('h3');
    nameEl.className = 'subject-card__name';
    nameEl.textContent = subject.name;

    const countsEl = document.createElement('div');
    countsEl.className = 'subject-card__counts';
    countsEl.textContent = `${calc.attended} / ${calc.total} attended · ${calc.missed} missed`;

    info.append(nameEl, countsEl);

    const pctEl = document.createElement('div');
    pctEl.className = `subject-card__percent ${meta.textClass}`;
    pctEl.textContent = formatPercent(calc.percentage);

    top.append(info, pctEl);

    // Progress bar with 75% marker
    const bar = document.createElement('div');
    bar.className = 'subject-card__bar';
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', `${subject.name} attendance progress`);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-valuenow', String(Math.round(calc.percentage * 10) / 10));

    const fill = document.createElement('div');
    fill.className = `subject-card__bar-fill subject-card__bar-fill--${calc.status}`;
    fill.style.width = `${Math.max(0, Math.min(100, calc.percentage))}%`;

    const marker = document.createElement('div');
    marker.className = 'subject-card__bar-marker';
    marker.setAttribute('aria-hidden', 'true');

    bar.append(fill, marker);

    // Verdict line
    const verdict = document.createElement('p');
    verdict.className = 'subject-card__verdict';
    if (calc.status === 'safe') {
      verdict.textContent =
        calc.safeToMiss === 0
          ? 'Just above 75% — 0 safe misses.'
          : `Can safely miss ${calc.safeToMiss} more ${pluralize(calc.safeToMiss, 'class', 'classes')}.`;
    } else if (calc.status === 'exact') {
      verdict.textContent = 'Exactly 75% — 0 safe misses remaining.';
    } else {
      verdict.textContent = `Attend next ${calc.classesNeeded} consecutive ${pluralize(calc.classesNeeded, 'class', 'classes')} to hit 75%.`;
    }

    // Actions row
    const actions = document.createElement('div');
    actions.className = 'subject-card__actions';

    const quickGroup = document.createElement('div');
    quickGroup.className = 'subject-card__quick-group';

    const attendBtn = document.createElement('button');
    attendBtn.type = 'button';
    attendBtn.className = 'icon-btn icon-btn--attend';
    attendBtn.dataset.action = 'attend';
    attendBtn.textContent = '+ Attend';
    attendBtn.setAttribute('aria-label', `Log 1 attended class for ${subject.name}`);

    const missBtn = document.createElement('button');
    missBtn.type = 'button';
    missBtn.className = 'icon-btn icon-btn--miss';
    missBtn.dataset.action = 'miss';
    missBtn.textContent = '+ Miss';
    missBtn.setAttribute('aria-label', `Log 1 missed class for ${subject.name}`);

    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'icon-btn';
    loadBtn.dataset.action = 'load';
    loadBtn.textContent = 'Inspect';
    loadBtn.setAttribute('aria-label', `Load ${subject.name} in main calculator`);

    quickGroup.append(attendBtn, missBtn, loadBtn);

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'icon-btn icon-btn--delete';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.textContent = 'Delete';
    deleteBtn.setAttribute('aria-label', `Delete ${subject.name}`);

    actions.append(quickGroup, deleteBtn);

    card.append(top, bar, verdict, actions);
    return card;
  }

  /**
   * Renders the full multi-subject tracker list, empty state, and combined overview.
   */
  function renderSubjects() {
    dom.subjectsList.replaceChildren();

    const hasSubjects = state.subjects.length > 0;
    dom.subjectsEmptyState.hidden = hasSubjects;

    if (hasSubjects) {
      const fragment = document.createDocumentFragment();
      state.subjects.forEach((subject) => {
        fragment.appendChild(createSubjectCard(subject));
      });
      dom.subjectsList.appendChild(fragment);
    }

    renderCombinedSummary();
    renderClearAllControl();
  }

  function clearSubjectErrors() {
    setFieldError(dom.subjectNameInput, dom.subjectNameError, '');
    setFieldError(dom.subjectTotalInput, dom.subjectTotalError, '');
    setFieldError(dom.subjectAttendedInput, dom.subjectAttendedError, '');
    setFormAlert(dom.subjectFormAlert, '');
  }

  function handleAddSubject(event) {
    event.preventDefault();

    const result = validateSubjectInput(
      dom.subjectNameInput.value,
      dom.subjectTotalInput.value,
      dom.subjectAttendedInput.value
    );

    if (!result.valid) {
      setFieldError(dom.subjectNameInput, dom.subjectNameError, result.errors.name);
      setFieldError(dom.subjectTotalInput, dom.subjectTotalError, result.errors.total);
      setFieldError(dom.subjectAttendedInput, dom.subjectAttendedError, result.errors.attended);
      setFormAlert(dom.subjectFormAlert, result.errors.form);
      return;
    }

    clearSubjectErrors();
    state.subjects.push({
      id: generateId(),
      name: result.name,
      total: result.total,
      attended: result.attended,
    });
    saveSubjects(state.subjects);
    renderSubjects();

    dom.subjectForm.reset();
    dom.subjectNameInput.focus();
    showToast(`Added "${result.name}" to your tracker.`);
  }

  function handleSubjectCardAction(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;

    const card = button.closest('[data-subject-id]');
    if (!card) return;

    const subjectId = card.dataset.subjectId;
    const index = state.subjects.findIndex((s) => s.id === subjectId);
    if (index === -1) return;

    const subject = state.subjects[index];
    const action = button.dataset.action;

    if (action === 'attend') {
      subject.total += 1;
      subject.attended += 1;
      saveSubjects(state.subjects);
      renderSubjects();
      showToast(`Logged attended class for ${subject.name}.`);
      return;
    }

    if (action === 'miss') {
      subject.total += 1;
      saveSubjects(state.subjects);
      renderSubjects();
      showToast(`Logged missed class for ${subject.name}.`);
      return;
    }

    if (action === 'load') {
      dom.totalInput.value = String(subject.total);
      dom.attendedInput.value = String(subject.attended);
      evaluateCalculator({ showEmptyErrors: true });
      document.getElementById('calculator').scrollIntoView({ behavior: 'smooth' });
      showToast(`Loaded ${subject.name} into calculator.`);
      return;
    }

    if (action === 'delete') {
      const removedName = subject.name;
      state.subjects.splice(index, 1);
      saveSubjects(state.subjects);
      renderSubjects();
      showToast(`Removed "${removedName}".`);
    }
  }

  /* ------------------------------------------------------------------------
     7. Event Wiring & Initialization
     ------------------------------------------------------------------------ */

  function bindEvents() {
    // Responsive nav toggle
    dom.navToggle.addEventListener('click', () => {
      const isExpanded = dom.navToggle.getAttribute('aria-expanded') === 'true';
      dom.navToggle.setAttribute('aria-expanded', String(!isExpanded));
      dom.navLinks.classList.toggle('is-open', !isExpanded);
    });

    dom.navLinks.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        dom.navToggle.setAttribute('aria-expanded', 'false');
        dom.navLinks.classList.remove('is-open');
      });
    });

    // Main calculator instant recalculation & submit
    dom.totalInput.addEventListener('input', () => evaluateCalculator({ showEmptyErrors: false }));
    dom.attendedInput.addEventListener('input', () => evaluateCalculator({ showEmptyErrors: false }));

    dom.calculatorForm.addEventListener('submit', (event) => {
      event.preventDefault();
      evaluateCalculator({ showEmptyErrors: true });
    });

    dom.resetBtn.addEventListener('click', resetCalculator);

    // Preset chips
    dom.presetChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        dom.totalInput.value = chip.dataset.total || '';
        dom.attendedInput.value = chip.dataset.attended || '';
        evaluateCalculator({ showEmptyErrors: true });
      });
    });

    // Quick-send current valid calculation into Add Subject form
    dom.quickSaveSubjectBtn.addEventListener('click', () => {
      if (!state.currentValidCalc) return;
      dom.subjectTotalInput.value = String(state.currentValidCalc.total);
      dom.subjectAttendedInput.value = String(state.currentValidCalc.attended);
      clearSubjectErrors();
      document.getElementById('subjects').scrollIntoView({ behavior: 'smooth' });
      window.setTimeout(() => dom.subjectNameInput.focus(), 380);
      showToast('Copied numbers below — enter a subject name to save.');
    });

    // Subject tracker events
    dom.subjectForm.addEventListener('submit', handleAddSubject);
    dom.subjectNameInput.addEventListener('input', () =>
      setFieldError(dom.subjectNameInput, dom.subjectNameError, '')
    );
    dom.subjectTotalInput.addEventListener('input', () => {
      setFieldError(dom.subjectTotalInput, dom.subjectTotalError, '');
      setFormAlert(dom.subjectFormAlert, '');
    });
    dom.subjectAttendedInput.addEventListener('input', () => {
      setFieldError(dom.subjectAttendedInput, dom.subjectAttendedError, '');
      setFormAlert(dom.subjectFormAlert, '');
    });
    dom.subjectsList.addEventListener('click', handleSubjectCardAction);

    // Inline Clear All confirmation
    dom.clearAllBtn.addEventListener('click', () => {
      state.isClearConfirmOpen = true;
      renderClearAllControl();
    });

    dom.cancelClearBtn.addEventListener('click', () => {
      state.isClearConfirmOpen = false;
      renderClearAllControl();
    });

    dom.confirmClearBtn.addEventListener('click', () => {
      state.subjects = [];
      state.isClearConfirmOpen = false;
      saveSubjects(state.subjects);
      renderSubjects();
      showToast('Cleared all tracked subjects.');
    });
  }

  function init() {
    // Sync gauge SVG circumference cleanly
    dom.gaugeProgress.style.strokeDasharray = String(GAUGE_CIRCUMFERENCE);
    dom.gaugeProgress.style.strokeDashoffset = String(GAUGE_CIRCUMFERENCE);

    state.subjects = loadSubjects();
    renderIdleResult('empty');
    renderSubjects();
    bindEvents();
  }

  init();
})();
