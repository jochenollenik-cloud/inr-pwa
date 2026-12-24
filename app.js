(() => {
    'use strict';
  
    const STORAGE_KEY = 'marcumar_inr_diary_v1';
    const MG_PER_TABLET = 3.0;
    const EXTREME_LOW = 1.5;
    const EXTREME_HIGH = 4.5;
    const QUICK_DOSES = [0, 0.5, 1.0, 1.5, 2.0];
    const WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  
    // ==================== ZUSTAND ====================
    let state = {
      version: 1,
      initialized: false,
      settings: {
        medication: 'Marcumar 3 mg',
        targetMin: 2.2,
        targetMax: 3.0
      },
      entries: [] // { id, date, inr, doses: [7 numbers], note, isDemo?, updatedAt }
    };
  
    let ui = {
      activeTab: 'measure',
      editingId: null,
      plannerMode: 'start', // 'start' = Ab Messdatum (+6 Tage), 'monsun' = Mo–So
      doses: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
      currentSuggestion: null,
      selectedChartId: null
    };
  
    // ==================== HELFER ====================
    function todayISO() {
      return formatISODate(new Date());
    }
  
    function parseISODate(iso) {
      const [y, m, d] = String(iso).split('-').map(Number);
      return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
    }
  
    function formatISODate(date) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  
    function addDaysISO(iso, offset) {
      const d = parseISODate(iso);
      d.setDate(d.getDate() + offset);
      return formatISODate(d);
    }
  
    function getMondayOfWeekISO(iso) {
      const d = parseISODate(iso);
      const day = d.getDay(); // 0=So..6=Sa
      const diff = day === 0 ? -6 : 1 - day;
      d.setDate(d.getDate() + diff);
      return formatISODate(d);
    }
  
    function formatGermanDate(iso) {
      if (!iso) return '';
      const d = parseISODate(iso);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${dd}.${mm}.${yyyy}`;
    }
  
    function formatShortDayDate(iso) {
      const d = parseISODate(iso);
      const wd = WEEKDAYS_SHORT[d.getDay()];
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${wd}, ${dd}.${mm}.`;
    }
  
    function parseDecimal(val) {
      if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
      if (typeof val !== 'string') return NaN;
      const cleaned = val.trim().replace(',', '.');
      if (!cleaned) return NaN;
      const num = Number(cleaned);
      return Number.isFinite(num) ? num : NaN;
    }
  
    function fmtNum(num, decimals = 1) {
      return Number(num).toFixed(decimals).replace('.', ',');
    }
  
    function roundHalf(num) {
      return Math.round(num * 2) / 2;
    }
  
    function sumDoses(doses) {
      return roundHalf((doses || []).reduce((acc, v) => acc + (Number(v) || 0), 0));
    }
  
    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }
  
    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(showToast._timer);
      showToast._timer = setTimeout(() => el.classList.add('hidden'), 2800);
    }
  
    // ==================== SPEICHERUNG & DEMO ====================
    function createDemoEntries() {
      const base = todayISO();
      return [
        {
          id: 'demo-1',
          date: addDaysISO(base, -28),
          inr: 2.0,
          doses: [1.5, 1.0, 1.0, 1.5, 1.0, 1.0, 1.0],
          note: 'Leicht unter Zielbereich',
          isDemo: true,
          updatedAt: Date.now()
        },
        {
          id: 'demo-2',
          date: addDaysISO(base, -21),
          inr: 2.4,
          doses: [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
          note: 'Stabil im Ziel',
          isDemo: true,
          updatedAt: Date.now()
        },
        {
          id: 'demo-3',
          date: addDaysISO(base, -14),
          inr: 3.3,
          doses: [0.5, 1.0, 1.0, 0.5, 1.0, 1.0, 1.0],
          note: 'Etwas erhöht nach Infekt',
          isDemo: true,
          updatedAt: Date.now()
        },
        {
          id: 'demo-4',
          date: addDaysISO(base, -7),
          inr: 2.7,
          doses: [1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 1.0],
          note: 'Wieder gut im Zielkorridor',
          isDemo: true,
          updatedAt: Date.now()
        },
        {
          id: 'demo-5',
          date: addDaysISO(base, -1),
          inr: 2.6,
          doses: [1.0, 1.0, 1.0, 1.0, 1.0, 0.5, 1.0],
          note: 'Routinekontrolle',
          isDemo: true,
          updatedAt: Date.now()
        }
      ];
    }
  
    function loadState() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            state.initialized = true;
            state.settings = {
              medication: 'Marcumar 3 mg',
              targetMin: Number(parsed.settings?.targetMin) || 2.2,
              targetMax: Number(parsed.settings?.targetMax) || 3.0
            };
            state.entries = Array.isArray(parsed.entries) ? parsed.entries : [];
            return;
          }
        }
      } catch (err) {
        console.error('Fehler beim Laden aus localStorage:', err);
      }
  
      // Erster Start -> Demo-Datensatz laden (mit 1-Klick löschbar)
      state.initialized = true;
      state.entries = createDemoEntries();
      saveState();
    }
  
    function saveState() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (err) {
        console.error('Fehler beim Speichern:', err);
        showToast('Speicher voll oder blockiert.');
      }
    }
  
    function getSortedEntriesAsc(excludeId = null) {
      return state.entries
        .filter((e) => e.id !== excludeId)
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date) || (a.updatedAt || 0) - (b.updatedAt || 0));
    }
  
    function getSortedEntriesDesc() {
      return getSortedEntriesAsc().reverse();
    }
  
    // ==================== STATUS-KLASSIFIZIERUNG ====================
    function classifyInr(inr) {
      const { targetMin, targetMax } = state.settings;
      if (!Number.isFinite(inr)) {
        return { key: 'neutral', label: '–', isExtreme: false };
      }
      if (inr < EXTREME_LOW) {
        return { key: 'extreme', label: 'Extrem niedrig (<1,5)', isExtreme: true };
      }
      if (inr > EXTREME_HIGH) {
        return { key: 'extreme', label: 'Extrem hoch (>4,5)', isExtreme: true };
      }
      if (inr < targetMin) {
        return { key: 'low', label: 'Unter Ziel', isExtreme: false };
      }
      if (inr > targetMax) {
        return { key: 'high', label: 'Über Ziel', isExtreme: false };
      }
      return { key: 'ok', label: 'Im Ziel', isExtreme: false };
    }
  
    // ==================== DETERMINISTISCHE VORSCHLAGS-ENGINE ====================
    function distributeWeeklyDoses(weeklyTablets, pauseDay1 = false) {
      const safeTotal = Math.max(0, roundHalf(weeklyTablets));
      let remainingHalves = Math.round(safeTotal * 2);
  
      if (pauseDay1) {
        const doses = [0, 0, 0, 0, 0, 0, 0];
        const activeIndices = [1, 3, 5, 2, 4, 6]; // gleichmäßige Verteilung auf Tag 2–7
        const baseHalves = Math.floor(remainingHalves / 6);
        let rem = remainingHalves % 6;
        for (let i = 1; i <= 6; i++) {
          doses[i] = baseHalves * 0.5;
        }
        for (let k = 0; k < rem; k++) {
          doses[activeIndices[k]] = roundHalf(doses[activeIndices[k]] + 0.5);
        }
        return doses;
      }
  
      const doses = [0, 0, 0, 0, 0, 0, 0];
      const baseHalves = Math.floor(remainingHalves / 7);
      const rem = remainingHalves % 7;
      const spreadOrder = [0, 3, 5, 1, 4, 2, 6]; // möglichst alternierende Halbschritte
      for (let i = 0; i < 7; i++) {
        doses[i] = baseHalves * 0.5;
      }
      for (let k = 0; k < rem; k++) {
        doses[spreadOrder[k]] = roundHalf(doses[spreadOrder[k]] + 0.5);
      }
      return doses;
    }
  
    function findHistoricalReference(currentInr, baselineWeekly, currentDate, excludeId) {
      const asc = getSortedEntriesAsc(excludeId).filter((e) => e.date < currentDate);
      if (asc.length < 2) return null;
  
      const pairs = [];
      for (let i = 1; i < asc.length; i++) {
        const prev = asc[i - 1];
        const curr = asc[i];
        pairs.push({
          date: curr.date,
          inr: curr.inr,
          prevWeekly: sumDoses(prev.doses),
          chosenWeekly: sumDoses(curr.doses)
        });
      }
  
      // 1. Ähnlicher INR (±0,35) UND ähnliche Vorwochendosis (±1,5 Tbl)
      let matches = pairs.filter(
        (p) => Math.abs(p.inr - currentInr) <= 0.35 && Math.abs(p.prevWeekly - baselineWeekly) <= 1.5
      );
      let strict = true;
  
      // 2. Fallback: nur ähnlicher INR (±0,35)
      if (matches.length === 0) {
        matches = pairs.filter((p) => Math.abs(p.inr - currentInr) <= 0.35);
        strict = false;
      }
  
      if (matches.length === 0) return null;
  
      const avgChosen = roundHalf(
        matches.reduce((sum, m) => sum + m.chosenWeekly, 0) / matches.length
      );
      const avgDelta = roundHalf(
        matches.reduce((sum, m) => sum + (m.chosenWeekly - m.prevWeekly), 0) / matches.length
      );
  
      return {
        count: matches.length,
        strict,
        avgChosen,
        avgDelta,
        latestDate: matches[matches.length - 1].date
      };
    }
  
    function computeSuggestion(currentDate, currentInr, excludeId = null) {
      if (!Number.isFinite(currentInr) || currentInr <= 0) return null;
  
      const { targetMin, targetMax } = state.settings;
      const ascBefore = getSortedEntriesAsc(excludeId).filter((e) => e.date < currentDate);
      const prevEntry = ascBefore.length > 0 ? ascBefore[ascBefore.length - 1] : null;
  
      const hasPrev = Boolean(prevEntry);
      const baselineWeekly = hasPrev ? sumDoses(prevEntry.doses) : 7.0;
  
      // Trend zur Vorwoche
      let deltaInr = 0;
      let trendLabel = 'Kein Vorwert vorhanden';
      let trendDir = 'flat';
      if (hasPrev) {
        deltaInr = Number((currentInr - prevEntry.inr).toFixed(2));
        if (deltaInr >= 0.25) {
          trendDir = 'rising';
          trendLabel = `steigend (+${fmtNum(deltaInr, 2)} zur Vorwoche)`;
        } else if (deltaInr <= -0.25) {
          trendDir = 'falling';
          trendLabel = `fallend (${fmtNum(deltaInr, 2)} zur Vorwoche)`;
        } else {
          trendDir = 'stable';
          trendLabel = `stabil (${deltaInr >= 0 ? '+' : ''}${fmtNum(deltaInr, 2)} zur Vorwoche)`;
        }
      }
  
      // Deterministische Regelanpassung in 0,5-Tabletten-Schritten
      let adj = 0;
      let suggestPauseDay = false;
      const reasons = [];
  
      if (!hasPrev) {
        reasons.push(
          `Keine vorherige Messung vor dem ${formatGermanDate(currentDate)} vorhanden – als neutrale Ausgangsbasis werden 7,0 Tbl/Woche (1,0 Tbl/Tag) angenommen.`
        );
      } else {
        reasons.push(
          `Vorwochen-Dosis (${formatGermanDate(prevEntry.date)}): ${fmtNum(baselineWeekly)} Tbl/Woche bei INR ${fmtNum(prevEntry.inr)}.`
        );
      }
  
      if (currentInr > targetMax) {
        const over = currentInr - targetMax;
        if (currentInr > EXTREME_HIGH || over >= 1.0) {
          adj = currentInr > EXTREME_HIGH ? -2.0 : -1.5;
          suggestPauseDay = true;
          reasons.push(
            `INR liegt deutlich über dem Zielkorridor (${fmtNum(targetMin)}–${fmtNum(targetMax)}): Reduktion um ${fmtNum(Math.abs(adj))} Tbl/Woche inkl. möglichem Pausentag an Tag 1.`
          );
        } else if (over > 0.3) {
          adj = -1.0;
          if (trendDir === 'rising') {
            adj = -1.5;
            if (over >= 0.7) suggestPauseDay = true;
          } else if (trendDir === 'falling' && deltaInr <= -0.4) {
            adj = -0.5;
          }
          reasons.push(
            `INR liegt moderat über dem Zielkorridor, Trend ist ${trendLabel} → Anpassung um ${fmtNum(adj)} Tbl/Woche.`
          );
        } else {
          adj = -0.5;
          if (trendDir === 'rising') adj = -1.0;
          if (trendDir === 'falling' && deltaInr <= -0.3) adj = 0;
          reasons.push(
            `INR liegt leicht über dem Zielkorridor, Trend ist ${trendLabel} → Anpassung um ${adj >= 0 ? '+' : ''}${fmtNum(adj)} Tbl/Woche.`
          );
        }
      } else if (currentInr < targetMin) {
        const under = targetMin - currentInr;
        if (currentInr < EXTREME_LOW || under > 0.5) {
          adj = currentInr < EXTREME_LOW ? 1.5 : 1.0;
          if (trendDir === 'falling' && adj < 1.5) adj = 1.5;
          reasons.push(
            `INR liegt deutlich unter dem Zielkorridor (${fmtNum(targetMin)}–${fmtNum(targetMax)}), Trend ist ${trendLabel} → Erhöhung um +${fmtNum(adj)} Tbl/Woche.`
          );
        } else {
          adj = 0.5;
          if (trendDir === 'falling') adj = 1.0;
          if (trendDir === 'rising' && deltaInr >= 0.3) adj = 0;
          reasons.push(
            `INR liegt leicht unter dem Zielkorridor, Trend ist ${trendLabel} → Anpassung um ${adj >= 0 ? '+' : ''}${fmtNum(adj)} Tbl/Woche.`
          );
        }
      } else {
        // Im Zielbereich
        if (hasPrev && currentInr >= targetMax - 0.15 && trendDir === 'rising' && deltaInr >= 0.35) {
          adj = -0.5;
          reasons.push(
            `INR liegt noch im Zielkorridor, aber am oberen Rand mit deutlich steigendem Trend (${trendLabel}) → vorsichtige Reduktion um −0,5 Tbl/Woche.`
          );
        } else if (hasPrev && currentInr <= targetMin + 0.15 && trendDir === 'falling' && deltaInr <= -0.35) {
          adj = 0.5;
          reasons.push(
            `INR liegt noch im Zielkorridor, aber am unteren Rand mit deutlich fallendem Trend (${trendLabel}) → vorsichtige Erhöhung um +0,5 Tbl/Woche.`
          );
        } else {
          adj = 0;
          reasons.push(
            `INR liegt im Zielkorridor (${fmtNum(targetMin)}–${fmtNum(targetMax)}), Trend ist ${trendLabel} → Wochensumme beibehalten.`
          );
        }
      }
  
      const suggestedWeekly = Math.max(0, roundHalf(baselineWeekly + adj));
      const suggestedDoses = distributeWeeklyDoses(suggestedWeekly, suggestPauseDay);
      const histRef = findHistoricalReference(currentInr, baselineWeekly, currentDate, excludeId);
  
      return {
        baselineWeekly,
        adj,
        suggestedWeekly,
        suggestedDoses,
        suggestPauseDay,
        reasons,
        histRef
      };
    }
  
    // ==================== RENDERING TAB 1 (MESSUNG) ====================
    function renderExtremeWarning(el, inr) {
      if (!Number.isFinite(inr)) {
        el.classList.add('hidden');
        return;
      }
      if (inr < EXTREME_LOW) {
        el.innerHTML = `<strong>Achtung: Stark erniedrigter INR (${fmtNum(inr)} &lt; 1,5)</strong><span>Erhöhtes Thrombose-/Embolierisiko. Bitte zeitnah ärztlich abklären.</span>`;
        el.classList.remove('hidden');
      } else if (inr > EXTREME_HIGH) {
        el.innerHTML = `<strong>Achtung: Stark erhöhter INR (${fmtNum(inr)} &gt; 4,5)</strong><span>Erhöhtes Blutungsrisiko. Bitte ärztlichen Rat einholen und auf Blutungszeichen achten.</span>`;
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    }
  
    function renderInrFeedbackAndSuggestion() {
      const inr = parseDecimal(document.getElementById('inrInput').value);
      const dateVal = document.getElementById('measureDate').value || todayISO();
      const status = classifyInr(inr);
  
      const pill = document.getElementById('inrStatusPill');
      pill.className = `status-pill ${status.key}`;
      pill.textContent = status.label;
  
      renderExtremeWarning(document.getElementById('extremeBannerInput'), inr);
  
      // Schnell-Button "1 Tag aussetzen" bei erhöhtem INR (> targetMax)
      const pauseCard = document.getElementById('pauseQuickCard');
      if (Number.isFinite(inr) && inr > state.settings.targetMax) {
        pauseCard.classList.remove('hidden');
      } else {
        pauseCard.classList.add('hidden');
        document.getElementById('pauseWarningBox').classList.add('hidden');
      }
  
      // Vorschlags-Engine
      const suggCard = document.getElementById('suggestionCard');
      const suggBody = document.getElementById('suggestionBody');
  
      const suggestion = computeSuggestion(dateVal, inr, ui.editingId);
      ui.currentSuggestion = suggestion;
  
      if (!suggestion) {
        suggCard.classList.add('hidden');
        return;
      }
  
      suggCard.classList.remove('hidden');
      const mgTotal = suggestion.suggestedWeekly * MG_PER_TABLET;
      const diffStr =
        suggestion.adj > 0
          ? `+${fmtNum(suggestion.adj)} Tbl`
          : suggestion.adj < 0
          ? `${fmtNum(suggestion.adj)} Tbl`
          : '±0,0 Tbl (unverändert)';
  
      let histHtml = '';
      if (suggestion.histRef) {
        const ref = suggestion.histRef;
        const scopeText = ref.strict
          ? 'bei ähnlichem INR und ähnlicher Vorwochendosis'
          : 'bei ähnlichem INR-Niveau';
        const refDeltaStr =
          ref.avgDelta > 0
            ? `+${fmtNum(ref.avgDelta)} Tbl`
            : `${fmtNum(ref.avgDelta)} Tbl`;
        histHtml = `
          <div class="historical-ref">
            <strong>Historischer Referenzwert:</strong> In <strong>${ref.count}</strong> früheren Messung(en) ${scopeText} hast du im Schnitt <strong>${fmtNum(ref.avgChosen)} Tbl/Woche</strong> (${refDeltaStr}) gewählt (zuletzt am ${formatGermanDate(ref.latestDate)}).
          </div>
        `;
      } else {
        histHtml = `
          <div class="historical-ref muted">
            <strong>Historischer Referenzwert:</strong> Noch keine vergleichbare Vorwoche mit ähnlichem INR-Niveau in deiner Historie vorhanden.
          </div>
        `;
      }
  
      suggBody.innerHTML = `
        <div class="suggestion-highlight tabular">
          <div>
            <span class="small muted">Vorgeschlagene Wochensumme</span><br>
            <strong style="font-size:1.15rem;color:var(--primary)">${fmtNum(suggestion.suggestedWeekly)} Tabletten</strong>
            <span class="small muted">(${fmtNum(mgTotal)} mg · ${diffStr})</span>
          </div>
          ${suggestion.suggestPauseDay ? '<span class="status-pill high">inkl. Pausentag (Tag 1 = 0)</span>' : ''}
        </div>
        <div>
          <strong>Warum dieser Vorschlag?</strong>
          <ul class="suggestion-reasons">
            ${suggestion.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}
          </ul>
        </div>
        ${histHtml}
      `;
    }
  
    function getPlannerDates() {
      const measureDate = document.getElementById('measureDate').value || todayISO();
      const startISO = ui.plannerMode === 'monsun' ? getMondayOfWeekISO(measureDate) : measureDate;
      const dates = [];
      for (let i = 0; i < 7; i++) {
        dates.push(addDaysISO(startISO, i));
      }
      return dates;
    }
  
    function renderPlanner() {
      const container = document.getElementById('plannerRows');
      const dates = getPlannerDates();
  
      container.innerHTML = dates
        .map((iso, idx) => {
          const dose = ui.doses[idx];
          const mg = dose * MG_PER_TABLET;
          const isExtra = !QUICK_DOSES.includes(dose);
          const dayPrefix = idx === 0 && ui.plannerMode === 'start' ? 'Tag 1 · ' : '';
  
          return `
            <div class="day-row" data-day-index="${idx}">
              <div class="day-row-top">
                <span class="day-label">${dayPrefix}${formatShortDayDate(iso)}</span>
                <span class="day-mg tabular">
                  <strong>${dose === 0 ? 'Pause' : `${fmtNum(dose)} Tbl`}</strong> (${fmtNum(mg)} mg)
                </span>
              </div>
              <div class="dose-chips">
                ${QUICK_DOSES.map((q) => {
                  const active = dose === q ? 'active' : '';
                  const pauseClass = q === 0 ? 'pause' : '';
                  const label = q === 0 ? '0' : fmtNum(q);
                  return `<button type="button" class="dose-chip ${pauseClass} ${active}" data-idx="${idx}" data-val="${q}">${label}</button>`;
                }).join('')}
                <button type="button" class="dose-chip dose-chip-extra ${isExtra ? 'active' : ''}" data-idx="${idx}" data-extra="1" title="Um +0,5 Tbl erhöhen">+0,5</button>
              </div>
            </div>
          `;
        })
        .join('');
  
      const totalTbl = sumDoses(ui.doses);
      const totalMg = totalTbl * MG_PER_TABLET;
      const avgTbl = totalTbl / 7;
      const avgMg = totalMg / 7;
  
      document.getElementById('planSumTablets').textContent = `${fmtNum(totalTbl)} Tbl`;
      document.getElementById('planSumMg').textContent = `${fmtNum(totalMg)} mg`;
      document.getElementById('planAvgTablets').textContent = `${fmtNum(avgTbl, 2)} Tbl`;
      document.getElementById('planAvgMg').textContent = `${fmtNum(avgMg, 1)} mg/Tag`;
    }
  
    // ==================== RENDERING TAB 2 (VERLAUF & CHARTS) ====================
    function renderHistory() {
      const asc = getSortedEntriesAsc();
      const desc = asc.slice().reverse();
  
      // Extremwert-Banner für aktuellste Messung
      const latestBanner = document.getElementById('extremeBannerLatest');
      if (desc.length > 0) {
        renderExtremeWarning(latestBanner, desc[0].inr);
      } else {
        latestBanner.classList.add('hidden');
      }
  
      // Kennzahlen
      const statsEl = document.getElementById('historySummaryCards');
      if (asc.length === 0) {
        statsEl.innerHTML = '';
      } else {
        const latest = desc[0];
        const inTargetCount = asc.filter(
          (e) => e.inr >= state.settings.targetMin && e.inr <= state.settings.targetMax
        ).length;
        const ttrPct = Math.round((inTargetCount / asc.length) * 100);
        const latestWeekly = sumDoses(latest.doses);
  
        statsEl.innerHTML = `
          <div class="stat-card">
            <div class="stat-title">Letzter INR</div>
            <div class="stat-val">${fmtNum(latest.inr)}</div>
          </div>
          <div class="stat-card">
            <div class="stat-title">Im Zielbereich</div>
            <div class="stat-val">${ttrPct} %</div>
          </div>
          <div class="stat-card">
            <div class="stat-title">Letzte Woche</div>
            <div class="stat-val">${fmtNum(latestWeekly)} Tbl</div>
          </div>
        `;
      }
  
      renderCharts(asc);
      renderHistoryList(desc);
    }
  
    function renderCharts(asc) {
      const inrSvg = document.getElementById('inrChartSvg');
      const doseSvg = document.getElementById('doseChartSvg');
      const tooltip = document.getElementById('chartTooltip');
  
      if (asc.length === 0) {
        inrSvg.innerHTML = `<text x="180" y="95" text-anchor="middle" fill="#64748b" font-size="13">Noch keine Messungen vorhanden.</text>`;
        doseSvg.innerHTML = '';
        tooltip.textContent = 'Erfasse eine Messung, um den Verlauf zu sehen.';
        return;
      }
  
      const W = 360;
      const H1 = 190;
      const H2 = 115;
      const padL = 34;
      const padR = 14;
      const padT = 14;
      const padB = 26;
      const plotW = W - padL - padR;
      const plotH1 = H1 - padT - padB;
  
      const { targetMin, targetMax } = state.settings;
      const inrs = asc.map((e) => e.inr);
      const yMin = Math.max(0.5, Math.floor((Math.min(...inrs, targetMin, 1.5) - 0.3) * 2) / 2);
      const yMax = Math.ceil((Math.max(...inrs, targetMax, 3.5) + 0.3) * 2) / 2;
  
      const xForIndex = (i) =>
        asc.length === 1 ? padL + plotW / 2 : padL + (i / (asc.length - 1)) * plotW;
      const yForInr = (val) => padT + ((yMax - val) / (yMax - yMin)) * plotH1;
  
      // Zielkorridor Rechteck
      const yCorridorTop = yForInr(Math.min(yMax, targetMax));
      const yCorridorBot = yForInr(Math.max(yMin, targetMin));
  
      // Y-Achsen-Ticks
      const ticks = [];
      for (let v = yMin; v <= yMax + 0.001; v += 0.5) {
        ticks.push(Number(v.toFixed(1)));
      }
  
      const gridSvg = ticks
        .map((t) => {
          const y = yForInr(t);
          return `
            <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1" />
            <text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#64748b">${fmtNum(t)}</text>
          `;
        })
        .join('');
  
      const corridorSvg = `
        <rect x="${padL}" y="${yCorridorTop}" width="${plotW}" height="${Math.max(0, yCorridorBot - yCorridorTop)}" fill="rgba(21, 127, 84, 0.14)" />
        <line x1="${padL}" y1="${yCorridorTop}" x2="${W - padR}" y2="${yCorridorTop}" stroke="#157f54" stroke-dasharray="3 3" stroke-width="1" />
        <line x1="${padL}" y1="${yCorridorBot}" x2="${W - padR}" y2="${yCorridorBot}" stroke="#157f54" stroke-dasharray="3 3" stroke-width="1" />
      `;
  
      const pointsAttr = asc
        .map((e, i) => `${xForIndex(i).toFixed(1)},${yForInr(e.inr).toFixed(1)}`)
        .join(' ');
  
      const lineSvg =
        asc.length > 1
          ? `<polyline fill="none" stroke="#0f4c5c" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${pointsAttr}" />`
          : '';
  
      // Aktiver Punkt
      if (!ui.selectedChartId || !asc.some((e) => e.id === ui.selectedChartId)) {
        ui.selectedChartId = asc[asc.length - 1].id;
      }
  
      const dotsSvg = asc
        .map((e, i) => {
          const cx = xForIndex(i);
          const cy = yForInr(e.inr);
          const cls = classifyInr(e.inr);
          const fill =
            cls.key === 'ok'
              ? '#157f54'
              : cls.key === 'extreme'
              ? '#b91c1c'
              : '#b45309';
          const isSel = e.id === ui.selectedChartId;
          const label =
            i === 0 || i === asc.length - 1 || asc.length <= 6
              ? `<text x="${cx}" y="${H1 - 7}" text-anchor="middle" font-size="9.5" fill="#64748b">${formatShortDayDate(e.date).split(', ')[1]}</text>`
              : '';
          return `
            ${label}
            <circle cx="${cx}" cy="${cy}" r="${isSel ? 6.5 : 4.5}" fill="${fill}" stroke="#ffffff" stroke-width="2" />
            <circle cx="${cx}" cy="${cy}" r="14" fill="transparent" class="chart-hit" data-id="${e.id}" style="cursor:pointer" />
          `;
        })
        .join('');
  
      inrSvg.innerHTML = `${gridSvg}${corridorSvg}${lineSvg}${dotsSvg}`;
  
      // Balkendiagramm: wöchentliche Tablettensumme
      const weeklyTotals = asc.map((e) => sumDoses(e.doses));
      const maxDose = Math.max(7, ...weeklyTotals) + 1;
      const plotH2 = H2 - 18 - 22;
      const barW = Math.min(26, Math.max(10, (plotW / asc.length) * 0.6));
  
      const barsSvg = asc
        .map((e, i) => {
          const sum = weeklyTotals[i];
          const cx = xForIndex(i);
          const bh = (sum / maxDose) * plotH2;
          const by = 18 + plotH2 - bh;
          const isSel = e.id === ui.selectedChartId;
          return `
            <rect x="${cx - barW / 2}" y="${by}" width="${barW}" height="${bh}" rx="3" fill="${isSel ? '#0f4c5c' : '#8ab6c1'}" class="chart-hit" data-id="${e.id}" style="cursor:pointer" />
            <text x="${cx}" y="${Math.max(11, by - 4)}" text-anchor="middle" font-size="9.5" fill="#334155" font-weight="${isSel ? '700' : '500'}">${fmtNum(sum)}</text>
          `;
        })
        .join('');
  
      doseSvg.innerHTML = `
        <line x1="${padL}" y1="${18 + plotH2}" x2="${W - padR}" y2="${18 + plotH2}" stroke="#cbd5e1" stroke-width="1" />
        ${barsSvg}
      `;
  
      // Tooltip aktualisieren
      const sel = asc.find((e) => e.id === ui.selectedChartId) || asc[asc.length - 1];
      const selSum = sumDoses(sel.doses);
      const selCls = classifyInr(sel.inr);
      tooltip.innerHTML = `
        <strong>${formatGermanDate(sel.date)}</strong> ·
        INR <strong>${fmtNum(sel.inr)}</strong>
        <span class="status-pill ${selCls.key}">${selCls.label}</span> ·
        Woche: <strong>${fmtNum(selSum)} Tbl</strong> (${fmtNum(selSum * MG_PER_TABLET)} mg)
        ${sel.note ? `<br><span class="muted">Notiz: ${escapeHtml(sel.note)}</span>` : ''}
      `;
    }
  
    function renderHistoryList(desc) {
      const list = document.getElementById('historyList');
      if (desc.length === 0) {
        list.innerHTML = `<p class="muted">Noch keine Messungen gespeichert. Starte im Tab „Messung“.</p>`;
        return;
      }
  
      list.innerHTML = desc
        .map((e) => {
          const cls = classifyInr(e.inr);
          const total = sumDoses(e.doses);
          const mg = total * MG_PER_TABLET;
          const avg = total / 7;
  
          const miniDays = (e.doses || [])
            .map((d, i) => {
              const iso = addDaysISO(e.date, i);
              const wd = WEEKDAYS_SHORT[parseISODate(iso).getDay()];
              return `<div class="mini-day"><span class="muted">${wd}</span><strong>${d === 0 ? '0' : fmtNum(d)}</strong></div>`;
            })
            .join('');
  
          return `
            <article class="history-item tabular">
              <div class="history-item-top">
                <div>
                  <strong>${formatGermanDate(e.date)}</strong>
                  ${e.isDemo ? '<span class="demo-tag">DEMO</span>' : ''}
                </div>
                <div>
                  <span class="history-inr">${fmtNum(e.inr)}</span>
                  <span class="status-pill ${cls.key}">${cls.label}</span>
                </div>
              </div>
              <div class="history-meta">
                <span>Woche: <strong>${fmtNum(total)} Tbl</strong> (${fmtNum(mg)} mg)</span>
                <span>Ø/Tag: <strong>${fmtNum(avg, 2)} Tbl</strong></span>
              </div>
              <div class="history-doses-mini">${miniDays}</div>
              ${e.note ? `<div class="history-note">${escapeHtml(e.note)}</div>` : ''}
              <div class="history-actions">
                <button type="button" class="btn btn-xs btn-ghost btn-edit-entry" data-id="${e.id}">Bearbeiten</button>
                <button type="button" class="btn btn-xs btn-danger-outline btn-delete-entry" data-id="${e.id}">Löschen</button>
              </div>
            </article>
          `;
        })
        .join('');
    }
  
    // ==================== RENDERING TAB 3 & GLOBAL ====================
    function renderGlobalUI() {
      const { targetMin, targetMax } = state.settings;
      document.getElementById('headerTargetBadge').textContent = `Ziel: ${fmtNum(targetMin)}–${fmtNum(targetMax)}`;
  
      const hasDemo = state.entries.some((e) => e.isDemo);
      document.getElementById('demoBanner').classList.toggle('hidden', !hasDemo);
  
      document.getElementById('settingTargetMin').value = fmtNum(targetMin);
      document.getElementById('settingTargetMax').value = fmtNum(targetMax);
      document.getElementById('storageStats').textContent =
        `Aktuell gespeichert: ${state.entries.length} Messung(en) ausschließlich lokal in diesem Browser.`;
    }
  
    function switchTab(tabName) {
      ui.activeTab = tabName;
      document.querySelectorAll('.tab-view').forEach((sec) => {
        sec.classList.toggle('active', sec.id === `tab-${tabName}`);
      });
      document.querySelectorAll('.nav-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.tab === tabName);
      });
  
      if (tabName === 'history') {
        renderHistory();
      } else if (tabName === 'data') {
        renderGlobalUI();
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  
    // ==================== AKTIONEN ====================
    function resetMeasureForm(keepDate = false) {
      ui.editingId = null;
      document.getElementById('editModeBanner').classList.add('hidden');
      document.getElementById('btnSaveEntry').textContent = 'Messung & finalen 7-Tage-Plan speichern';
  
      if (!keepDate) {
        document.getElementById('measureDate').value = todayISO();
      }
      document.getElementById('inrInput').value = '';
      document.getElementById('measureNote').value = '';
  
      // Starte Planer mit der letzten gespeicherten Wochenverteilung als bequeme Vorbelegung
      const desc = getSortedEntriesDesc();
      ui.doses = desc.length > 0 ? [...desc[0].doses] : [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0];
  
      renderInrFeedbackAndSuggestion();
      renderPlanner();
    }
  
    function startEditEntry(id) {
      const entry = state.entries.find((e) => e.id === id);
      if (!entry) return;
  
      ui.editingId = entry.id;
      ui.doses = [...entry.doses];
      document.getElementById('measureDate').value = entry.date;
      document.getElementById('inrInput').value = fmtNum(entry.inr);
      document.getElementById('measureNote').value = entry.note || '';
  
      document.getElementById('editModeText').textContent =
        `Eintrag vom ${formatGermanDate(entry.date)} wird bearbeitet`;
      document.getElementById('editModeBanner').classList.remove('hidden');
      document.getElementById('btnSaveEntry').textContent = 'Änderungen speichern';
  
      renderInrFeedbackAndSuggestion();
      renderPlanner();
      switchTab('measure');
    }
  
    function saveCurrentEntry() {
      const date = document.getElementById('measureDate').value;
      const inr = parseDecimal(document.getElementById('inrInput').value);
      const note = document.getElementById('measureNote').value.trim();
  
      if (!date) {
        showToast('Bitte ein gültiges Messdatum wählen.');
        return;
      }
      if (!Number.isFinite(inr) || inr < 0.5 || inr > 12.0) {
        showToast('Bitte einen gültigen INR-Wert (0,5 bis 12,0) eingeben.');
        return;
      }
  
      // Doppeltes Datum prüfen (nur bei Neuanlage)
      if (!ui.editingId && state.entries.some((e) => e.date === date)) {
        const ok = window.confirm(
          `Für den ${formatGermanDate(date)} existiert bereits eine Messung. Trotzdem als zusätzlichen Eintrag speichern?`
        );
        if (!ok) return;
      }
  
      if (ui.editingId) {
        const idx = state.entries.findIndex((e) => e.id === ui.editingId);
        if (idx !== -1) {
          state.entries[idx] = {
            ...state.entries[idx],
            date,
            inr: Number(inr.toFixed(2)),
            doses: [...ui.doses],
            note,
            isDemo: false,
            updatedAt: Date.now()
          };
        }
        showToast('Änderungen gespeichert.');
      } else {
        const newEntry = {
          id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          date,
          inr: Number(inr.toFixed(2)),
          doses: [...ui.doses],
          note,
          isDemo: false,
          updatedAt: Date.now()
        };
        state.entries.push(newEntry);
        ui.selectedChartId = newEntry.id;
        showToast('Messung & finaler Einnahmeplan gespeichert.');
      }
  
      saveState();
      renderGlobalUI();
      resetMeasureForm();
    }
  
    // ==================== CSV / JSON EXPORT & IMPORT ====================
    function downloadFile(filename, content, mimeType) {
      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  
    function exportJson() {
      const payload = {
        version: 1,
        exportedAt: new Date().toISOString(),
        settings: state.settings,
        entries: state.entries
      };
      downloadFile(
        `marcumar-inr-backup-${todayISO()}.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8'
      );
      showToast('JSON-Backup exportiert.');
    }
  
    function exportCsv() {
      const header =
        'Datum;INR;Tag1_Tbl;Tag2_Tbl;Tag3_Tbl;Tag4_Tbl;Tag5_Tbl;Tag6_Tbl;Tag7_Tbl;Wochensumme_Tbl;Wochensumme_mg;Durchschnitt_Tbl;Notiz';
      const rows = getSortedEntriesAsc().map((e) => {
        const sum = sumDoses(e.doses);
        const mg = sum * MG_PER_TABLET;
        const avg = sum / 7;
        const noteClean = String(e.note || '').replace(/;/g, ',').replace(/\r?\n/g, ' ');
        return [
          e.date,
          fmtNum(e.inr, 2),
          ...e.doses.map((d) => fmtNum(d, 1)),
          fmtNum(sum, 1),
          fmtNum(mg, 1),
          fmtNum(avg, 2),
          noteClean
        ].join(';');
      });
      const csv = '\uFEFF' + [header, ...rows].join('\n');
      downloadFile(`marcumar-inr-verlauf-${todayISO()}.csv`, csv, 'text/csv;charset=utf-8');
      showToast('CSV-Verlauf exportiert.');
    }
  
    function downloadCsvTemplate() {
      const sample =
        '\uFEFF' +
        [
          'Datum;INR;Tag1_Tbl;Tag2_Tbl;Tag3_Tbl;Tag4_Tbl;Tag5_Tbl;Tag6_Tbl;Tag7_Tbl;Notiz',
          '2026-12-01;2,5;1,0;1,0;1,0;1,0;1,0;0,5;1,0;Beispielwoche 1',
          '2026-12-08;2,8;1,0;1,0;1,0;1,0;1,0;0,5;1,0;Beispielwoche 2'
        ].join('\n');
      downloadFile('marcumar-inr-vorlage.csv', sample, 'text/csv;charset=utf-8');
    }
  
    function normalizeImportedDate(raw) {
      const s = String(raw || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      const de = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
      if (de) {
        return `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}`;
      }
      return null;
    }
  
    function handleJsonImport(file) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          const incoming = Array.isArray(parsed.entries) ? parsed.entries : Array.isArray(parsed) ? parsed : null;
          if (!incoming) throw new Error('Ungültige JSON-Struktur');
  
          const validEntries = incoming
            .filter((e) => e && normalizeImportedDate(e.date) && Number.isFinite(Number(e.inr)))
            .map((e) => ({
              id: e.id || `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              date: normalizeImportedDate(e.date),
              inr: Number(Number(e.inr).toFixed(2)),
              doses:
                Array.isArray(e.doses) && e.doses.length === 7
                  ? e.doses.map((d) => Math.max(0, roundHalf(Number(d) || 0)))
                  : distributeWeeklyDoses(7.0),
              note: String(e.note || ''),
              isDemo: Boolean(e.isDemo),
              updatedAt: e.updatedAt || Date.now()
            }));
  
          const replace = window.confirm(
            `${validEntries.length} gültige Einträge gefunden.\n\nOK = Bestehende Daten ERSETZEN\nAbbrechen = Mit bestehenden Daten ZUSAMMENFÜHREN`
          );
  
          if (replace) {
            state.entries = validEntries;
          } else {
            const existingIds = new Set(state.entries.map((x) => x.id));
            validEntries.forEach((v) => {
              if (!existingIds.has(v.id)) state.entries.push(v);
            });
          }
  
          if (parsed.settings && Number.isFinite(Number(parsed.settings.targetMin))) {
            state.settings.targetMin = Number(parsed.settings.targetMin);
            state.settings.targetMax = Number(parsed.settings.targetMax) || 3.0;
          }
  
          saveState();
          renderGlobalUI();
          renderHistory();
          showToast(`${validEntries.length} Einträge aus JSON importiert.`);
        } catch (err) {
          showToast('JSON-Import fehlgeschlagen: ungültiges Dateiformat.');
        }
      };
      reader.readAsText(file, 'utf-8');
    }
  
    function handleCsvImport(file) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const text = String(reader.result).replace(/^\uFEFF/, '');
          const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          if (lines.length < 2) throw new Error('Zu wenige Zeilen');
  
          const sep = lines[0].includes(';') ? ';' : ',';
          const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());
          const imported = [];
  
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(sep).map((c) => c.trim());
            const date = normalizeImportedDate(cols[0]);
            const inr = parseDecimal(cols[1]);
            if (!date || !Number.isFinite(inr)) continue;
  
            let doses;
            let note = '';
  
            // Prüfe ob 7 Einzeltage vorhanden sind (Datum;INR;T1..T7;...)
            if (cols.length >= 9 && Number.isFinite(parseDecimal(cols[8]))) {
              doses = cols.slice(2, 9).map((c) => Math.max(0, roundHalf(parseDecimal(c) || 0)));
              const noteIdx = headers.findIndex((h) => h.includes('notiz'));
              note = noteIdx >= 0 ? cols[noteIdx] || '' : cols[12] || cols[9] || '';
            } else {
              // Kurzformat: Datum;INR;Wochensumme;Notiz
              const weekly = parseDecimal(cols[2]);
              doses = distributeWeeklyDoses(Number.isFinite(weekly) ? weekly : 7.0);
              note = cols[3] || '';
            }
  
            imported.push({
              id: `csv-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
              date,
              inr: Number(inr.toFixed(2)),
              doses,
              note,
              isDemo: false,
              updatedAt: Date.now()
            });
          }
  
          if (imported.length === 0) throw new Error('Keine gültigen Zeilen');
  
          state.entries.push(...imported);
          saveState();
          renderGlobalUI();
          renderHistory();
          showToast(`${imported.length} Einträge aus CSV importiert.`);
        } catch (err) {
          showToast('CSV-Import fehlgeschlagen. Bitte Format prüfen.');
        }
      };
      reader.readAsText(file, 'utf-8');
    }
  
    // ==================== EVENT-BINDINGS ====================
    function bindEvents() {
      // Bottom Nav
      document.querySelectorAll('.nav-btn').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
      });
  
      // Demo löschen
      document.getElementById('btnDeleteDemo').addEventListener('click', () => {
        state.entries = state.entries.filter((e) => !e.isDemo);
        saveState();
        renderGlobalUI();
        resetMeasureForm();
        if (ui.activeTab === 'history') renderHistory();
        showToast('Demo-Daten wurden gelöscht.');
      });
  
      // Datum & INR Input
      document.getElementById('btnDateToday').addEventListener('click', () => {
        document.getElementById('measureDate').value = todayISO();
        renderInrFeedbackAndSuggestion();
        renderPlanner();
      });
  
      document.getElementById('measureDate').addEventListener('change', () => {
        renderInrFeedbackAndSuggestion();
        renderPlanner();
      });
  
      document.getElementById('inrInput').addEventListener('input', renderInrFeedbackAndSuggestion);
  
      document.getElementById('btnInrMinus').addEventListener('click', () => {
        const curr = parseDecimal(document.getElementById('inrInput').value);
        const next = Number.isFinite(curr) ? Math.max(0.5, curr - 0.1) : state.settings.targetMin;
        document.getElementById('inrInput').value = fmtNum(next, 1);
        renderInrFeedbackAndSuggestion();
      });
  
      document.getElementById('btnInrPlus').addEventListener('click', () => {
        const curr = parseDecimal(document.getElementById('inrInput').value);
        const next = Number.isFinite(curr) ? Math.min(12.0, curr + 0.1) : state.settings.targetMax;
        document.getElementById('inrInput').value = fmtNum(next, 1);
        renderInrFeedbackAndSuggestion();
      });
  
      // Vorschlag übernehmen
      document.getElementById('btnApplySuggestion').addEventListener('click', () => {
        if (!ui.currentSuggestion) return;
        ui.doses = [...ui.currentSuggestion.suggestedDoses];
        renderPlanner();
        if (ui.currentSuggestion.suggestPauseDay) {
          document.getElementById('pauseWarningBox').classList.remove('hidden');
        }
        showToast('Vorschlag in den 7-Tage-Plan übernommen.');
      });
  
      // Schnell-Button: 1 Tag aussetzen
      document.getElementById('btnPauseDay1').addEventListener('click', () => {
        ui.doses[0] = 0;
        renderPlanner();
        document.getElementById('pauseWarningBox').classList.remove('hidden');
        showToast('Tag 1 auf Pausentag (0 Tbl) gesetzt.');
      });
  
      // Planer-Modus (Ab Datum vs Mo-So)
      document.getElementById('plannerModeStart').addEventListener('click', () => {
        ui.plannerMode = 'start';
        document.getElementById('plannerModeStart').classList.add('active');
        document.getElementById('plannerModeMonSun').classList.remove('active');
        renderPlanner();
      });
  
      document.getElementById('plannerModeMonSun').addEventListener('click', () => {
        ui.plannerMode = 'monsun';
        document.getElementById('plannerModeMonSun').classList.add('active');
        document.getElementById('plannerModeStart').classList.remove('active');
        renderPlanner();
      });
  
      // Planer Dosis-Chips (Event Delegation)
      document.getElementById('plannerRows').addEventListener('click', (ev) => {
        const btn = ev.target.closest('.dose-chip');
        if (!btn) return;
        const idx = Number(btn.dataset.idx);
        if (btn.dataset.extra) {
          ui.doses[idx] = roundHalf(Math.min(4.0, (ui.doses[idx] || 0) + 0.5));
        } else {
          ui.doses[idx] = Number(btn.dataset.val);
        }
        if (idx === 0 && ui.doses[0] > 0) {
          document.getElementById('pauseWarningBox').classList.add('hidden');
        }
        renderPlanner();
      });
  
      // Speichern & Bearbeitung abbrechen
      document.getElementById('btnSaveEntry').addEventListener('click', saveCurrentEntry);
      document.getElementById('btnCancelEdit').addEventListener('click', () => {
        resetMeasureForm();
        showToast('Bearbeitung abgebrochen.');
      });
  
      // Tab 2: Chart-Auswahl, Nachtragen, Bearbeiten, Löschen
      document.getElementById('chartCard').addEventListener('click', (ev) => {
        const hit = ev.target.closest('.chart-hit');
        if (!hit) return;
        ui.selectedChartId = hit.dataset.id;
        renderCharts(getSortedEntriesAsc());
      });
  
      document.getElementById('btnJumpNewHistoric').addEventListener('click', () => {
        resetMeasureForm();
        switchTab('measure');
        document.getElementById('measureDate').focus();
      });
  
      document.getElementById('historyList').addEventListener('click', (ev) => {
        const editBtn = ev.target.closest('.btn-edit-entry');
        if (editBtn) {
          startEditEntry(editBtn.dataset.id);
          return;
        }
        const delBtn = ev.target.closest('.btn-delete-entry');
        if (delBtn) {
          const entry = state.entries.find((e) => e.id === delBtn.dataset.id);
          if (!entry) return;
          if (window.confirm(`Eintrag vom ${formatGermanDate(entry.date)} (INR ${fmtNum(entry.inr)}) wirklich löschen?`)) {
            state.entries = state.entries.filter((e) => e.id !== entry.id);
            saveState();
            renderGlobalUI();
            renderHistory();
            showToast('Eintrag gelöscht.');
          }
        }
      });
  
      // Tab 3: Einstellungen & Import/Export
      document.getElementById('btnSaveSettings').addEventListener('click', () => {
        const min = parseDecimal(document.getElementById('settingTargetMin').value);
        const max = parseDecimal(document.getElementById('settingTargetMax').value);
        if (!Number.isFinite(min) || !Number.isFinite(max) || min < 1.0 || max > 5.0 || min >= max) {
          showToast('Bitte gültigen Zielkorridor (Untergrenze < Obergrenze) eingeben.');
          return;
        }
        state.settings.targetMin = Number(min.toFixed(1));
        state.settings.targetMax = Number(max.toFixed(1));
        saveState();
        renderGlobalUI();
        renderInrFeedbackAndSuggestion();
        const fb = document.getElementById('settingsFeedback');
        fb.textContent = `Gespeichert: INR ${fmtNum(state.settings.targetMin)}–${fmtNum(state.settings.targetMax)}`;
        fb.classList.remove('hidden');
        setTimeout(() => fb.classList.add('hidden'), 2500);
      });
  
      document.getElementById('btnExportJson').addEventListener('click', exportJson);
      document.getElementById('btnExportCsv').addEventListener('click', exportCsv);
      document.getElementById('btnDownloadCsvTemplate').addEventListener('click', downloadCsvTemplate);
  
      document.getElementById('fileImportJson').addEventListener('change', (ev) => {
        if (ev.target.files?.[0]) handleJsonImport(ev.target.files[0]);
        ev.target.value = '';
      });
  
      document.getElementById('fileImportCsv').addEventListener('change', (ev) => {
        if (ev.target.files?.[0]) handleCsvImport(ev.target.files[0]);
        ev.target.value = '';
      });
  
      document.getElementById('btnLoadDemo').addEventListener('click', () => {
        const withoutOldDemo = state.entries.filter((e) => !e.isDemo);
        state.entries = [...withoutOldDemo, ...createDemoEntries()];
        saveState();
        renderGlobalUI();
        renderHistory();
        showToast('Demo-Datensatz geladen.');
      });
  
      document.getElementById('btnClearAllData').addEventListener('click', () => {
        if (window.confirm('Wirklich ALLE gespeicherten Messungen unwiderruflich löschen?')) {
          state.entries = [];
          saveState();
          renderGlobalUI();
          resetMeasureForm();
          renderHistory();
          showToast('Alle Daten gelöscht.');
        }
      });
    }
  
    // ==================== SERVICE WORKER & INIT ====================
    function registerServiceWorker() {
      if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('Service Worker Registrierung übersprungen:', err);
        });
      }
    }
  
    function init() {
      loadState();
      bindEvents();
      renderGlobalUI();
      resetMeasureForm();
      registerServiceWorker();
    }
  
    document.addEventListener('DOMContentLoaded', init);
  })();