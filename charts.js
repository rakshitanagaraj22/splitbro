window.SplitCharts = (() => {
  const PALETTE = ["#10b981", "#6366f1", "#f59e0b", "#ec4899", "#06b6d4", "#8b5cf6", "#ef4444", "#84cc16"];

  function renderDonut(container, entries, currencySymbol, totalLabel) {
    if (!entries.length) {
      container.innerHTML = `<div class="muted">No category data for current filter.</div>`;
      return;
    }
    const total = entries.reduce((acc, e) => acc + e[1], 0) || 1;
    const cx = 110, cy = 110, r = 78;
    const circum = 2 * Math.PI * r;
    let offset = 0;

    const slices = entries.map(([label, val], i) => {
      const pct = val / total;
      const dash = pct * circum;
      const color = PALETTE[i % PALETTE.length];
      const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="${color}" stroke-width="28"
        stroke-dasharray="${dash.toFixed(2)} ${(circum - dash).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})">
        <title>${label}: ${currencySymbol}${val.toFixed(2)} (${(pct * 100).toFixed(1)}%)</title>
      </circle>`;
      offset += dash;
      return { seg, label, val, pct, color };
    });

    container.innerHTML = `
      <div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;">
        <svg viewBox="0 0 220 220" width="200" height="200" style="flex-shrink:0;">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="var(--surface-3)" stroke-width="28" />
          ${slices.map(s => s.seg).join("")}
          <text x="${cx}" y="${cy - 6}" text-anchor="middle" fill="var(--muted)" font-size="11">${totalLabel}</text>
          <text x="${cx}" y="${cy + 15}" text-anchor="middle" fill="var(--text)" font-size="16" font-weight="800">${currencySymbol}${total.toFixed(0)}</text>
        </svg>
        <div class="legend-list" style="flex:1;min-width:170px;">
          ${slices.map(s => `
            <div class="legend-item">
              <span><span class="legend-dot" style="background:${s.color}"></span>${escapeHtml(s.label)}</span>
              <strong>${currencySymbol}${s.val.toFixed(2)} <span class="muted">(${(s.pct * 100).toFixed(0)}%)</span></strong>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  function renderMonthlyBars(container, totalMap, myShareMap, currencySymbol) {
    const months = Array.from(new Set([...Object.keys(totalMap), ...Object.keys(myShareMap)])).sort();
    if (!months.length) {
      container.innerHTML = `<div class="muted">No monthly spending history yet.</div>`;
      return;
    }
    const maxVal = Math.max(1, ...months.map(m => Math.max(totalMap[m] || 0, myShareMap[m] || 0)));
    const width = 460, height = 220, padL = 44, padB = 30, padT = 18;
    const chartW = width - padL - 16;
    const chartH = height - padB - padT;
    const slotW = chartW / months.length;
    const barW = Math.min(26, slotW * 0.34);

    const bars = months.map((m, idx) => {
      const tot = totalMap[m] || 0;
      const mine = myShareMap[m] || 0;
      const hTot = (tot / maxVal) * chartH;
      const hMine = (mine / maxVal) * chartH;
      const xCenter = padL + idx * slotW + slotW / 2;
      return `
        <rect x="${(xCenter - barW - 2).toFixed(1)}" y="${(padT + chartH - hTot).toFixed(1)}" width="${barW}" height="${hTot.toFixed(1)}" rx="5" fill="#6366f1">
          <title>${m} Group Total: ${currencySymbol}${tot.toFixed(2)}</title>
        </rect>
        <rect x="${(xCenter + 2).toFixed(1)}" y="${(padT + chartH - hMine).toFixed(1)}" width="${barW}" height="${hMine.toFixed(1)}" rx="5" fill="#10b981">
          <title>${m} Your Share: ${currencySymbol}${mine.toFixed(2)}</title>
        </rect>
        <text x="${xCenter.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="var(--muted)" font-size="11">${m}</text>
      `;
    }).join("");

    container.innerHTML = `
      <svg viewBox="0 0 ${width} ${height}" class="chart-svg">
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + chartH}" stroke="var(--border)" />
        <line x1="${padL}" y1="${padT + chartH}" x2="${width - 10}" y2="${padT + chartH}" stroke="var(--border)" />
        <text x="${padL - 6}" y="${padT + 8}" text-anchor="end" fill="var(--muted)" font-size="10">${currencySymbol}${Math.round(maxVal)}</text>
        <text x="${padL - 6}" y="${padT + chartH}" text-anchor="end" fill="var(--muted)" font-size="10">0</text>
        ${bars}
      </svg>
      <div style="display:flex;gap:16px;font-size:12px;margin-top:8px;">
        <span><span class="legend-dot" style="background:#6366f1"></span>Total Group Spend</span>
        <span><span class="legend-dot" style="background:#10b981"></span>Your Share</span>
      </div>
    `;
  }

  function renderHorizontalBars(container, entries, currencySymbol) {
    if (!entries.length) {
      container.innerHTML = `<div class="muted">No breakdown data available.</div>`;
      return;
    }
    const maxVal = Math.max(1, ...entries.map(e => e[1]));
    container.innerHTML = `<div class="stack">${entries.map(([label, val], i) => {
      const pct = Math.min(100, (val / maxVal) * 100);
      const color = PALETTE[i % PALETTE.length];
      return `
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;">
            <span>${escapeHtml(label)}</span>
            <strong>${currencySymbol}${val.toFixed(2)}</strong>
          </div>
          <div style="height:9px;background:var(--surface-3);border-radius:999px;overflow:hidden;">
            <div style="height:100%;width:${pct.toFixed(1)}%;background:${color};border-radius:999px;"></div>
          </div>
        </div>
      `;
    }).join("")}</div>`;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  return { renderDonut, renderMonthlyBars, renderHorizontalBars };
})();
