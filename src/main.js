import './style.css';

/**
 * GUIAS MODAL (VITE MINI)
 * - Importa GUIAS (TSV/Excel, CSV, e colagem do portal)
 * - Importa SADT (Pago / Em Auditoria / Devolvida)
 * - Filtra, edita em linha, salva em localStorage, exporta/importa JSON
 */

const STORAGE_KEY = 'guias_modal_vite_mini_v1';

const state = loadState() ?? {
  rows: [],
  q: '',
  remessaFilter: 'ALL',
  statusFilter: 'ALL',
  lastImport: null,
};

// --------------------------- UI bootstrap ---------------------------

const app = document.getElementById('app');
app.innerHTML = `
  <div class="container">
    <div class="header">
      <div>
        <div class="title">Guias • Remessas • Status</div>
        <div class="subtitle">Cole dados (1 linha ou milhares). O sistema detecta GUIAS e SADT automaticamente.</div>
      </div>
      <div class="actions">
        <button class="btn" id="btnImportGuias">Importar GUIAS</button>
        <button class="btn" id="btnImportSadt">Importar SADT</button>
        <button class="btn" id="btnExport">Exportar JSON</button>
        <button class="btn ghost" id="btnImportJson">Importar JSON</button>
        <button class="btn danger" id="btnClear">Limpar tudo</button>
        <input type="file" id="fileJson" accept="application/json" style="display:none" />
      </div>
    </div>

    <div class="panel">
      <div class="kpis" id="kpis"></div>
      <div class="filters">
        <input class="search" id="search" placeholder="Buscar por guia, nome, exame, remessa, descrição, status…" />
        <select class="select" id="remessaSelect"></select>
        <select class="select" id="statusSelect">
          <option value="ALL">Todos status</option>
          <option value="PAGO">Pago</option>
          <option value="EM AUDITORIA">Em Auditoria</option>
          <option value="DEVOLVIDA">Devolvida</option>
          <option value="SEM">Sem status</option>
        </select>
      </div>

      <div class="tableWrap">
        <table class="table">
          <thead>
            <tr>
              <th>Remessa</th>
              <th>Guia</th>
              <th>Nome</th>
              <th>Exame / Nomenclatura</th>
              <th>Descrição</th>
              <th>Data</th>
              <th>Qtd</th>
              <th>Valor</th>
              <th>Fonte</th>
              <th>Status (SADT)</th>
            </tr>
          </thead>
          <tbody id="tbody"></tbody>
        </table>
      </div>
    </div>
  </div>

  <div class="overlay" id="overlay" aria-hidden="true">
    <div class="modal" role="dialog" aria-modal="true">
      <div class="mh">
        <div>
          <h3 id="modalTitle">Importar</h3>
          <div class="sub" id="modalSub">Cole abaixo e clique em Importar.</div>
        </div>
        <button class="btn ghost" id="btnClose">Fechar</button>
      </div>
      <div class="mb">
        <textarea id="paste"></textarea>
        <div class="err" id="modalErr" style="display:none"></div>
      </div>
      <div class="mf">
        <div class="note" id="modalNote">Dica: cole direto do Excel (TAB) ou do portal. Se vier misturado, eu separo GUIAS e SADT.</div>
        <div style="display:flex; gap:10px; flex-wrap:wrap">
          <button class="btn ghost" id="btnClearPaste">Limpar texto</button>
          <button class="btn" id="btnDoImport">Importar</button>
        </div>
      </div>
    </div>
  </div>

  <div class="toast" id="toast"><div class="t" id="toastT"></div><div class="m" id="toastM"></div></div>
`;

const overlay = document.getElementById('overlay');
const pasteEl = document.getElementById('paste');
const modalTitle = document.getElementById('modalTitle');
const modalSub = document.getElementById('modalSub');
const modalErr = document.getElementById('modalErr');

let modalMode = 'guias';

// --------------------------- Events ---------------------------

document.getElementById('btnImportGuias').addEventListener('click', () => openModal('guias'));
document.getElementById('btnImportSadt').addEventListener('click', () => openModal('sadt'));
document.getElementById('btnClose').addEventListener('click', closeModal);
document.getElementById('btnClearPaste').addEventListener('click', () => {
  pasteEl.value = '';
  showModalErr('');
});

document.getElementById('btnDoImport').addEventListener('click', () => {
  const raw = pasteEl.value ?? '';
  doImport(raw);
});

document.getElementById('btnExport').addEventListener('click', exportJSON);
document.getElementById('btnImportJson').addEventListener('click', () => document.getElementById('fileJson').click());
document.getElementById('fileJson').addEventListener('change', importJSONFile);

document.getElementById('btnClear').addEventListener('click', () => {
  state.rows = [];
  state.lastImport = null;
  persist();
  render();
  toast('Limpo', 'Dados removidos.');
});

document.getElementById('search').addEventListener('input', (e) => {
  state.q = e.target.value ?? '';
  persist();
  render();
});

document.getElementById('remessaSelect').addEventListener('change', (e) => {
  state.remessaFilter = e.target.value;
  persist();
  render();
});

document.getElementById('statusSelect').addEventListener('change', (e) => {
  state.statusFilter = e.target.value;
  persist();
  render();
});

// inline edit
app.addEventListener('blur', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLElement)) return;
  if (!el.dataset || !el.dataset.field || !el.dataset.id) return;

  const id = el.dataset.id;
  const field = el.dataset.field;
  const row = state.rows.find(r => r.id === id);
  if (!row) return;

  const val = el.innerText.trim();
  if (field === 'valor') {
    row.valor = parseCurrencyBR(val);
  } else if (field === 'qtd') {
    row.qtd = toNumber(val);
  } else {
    row[field] = val;
  }

  persist();
  render();
}, true);

render();

// --------------------------- Modal helpers ---------------------------

function openModal(mode) {
  modalMode = mode;
  pasteEl.value = '';
  showModalErr('');
  overlay.style.display = 'flex';
  overlay.setAttribute('aria-hidden', 'false');

  if (mode === 'guias') {
    modalTitle.textContent = 'Importar GUIAS (ou misto)';
    modalSub.textContent = 'Cole GUIAS (1 linha ou milhares). Se vier SADT junto, eu separo e aplico.';
  } else {
    modalTitle.textContent = 'Importar SADT (Pago / Auditoria / Devolvida)';
    modalSub.textContent = 'Cole SADT. Se vier GUIAS junto, eu separo e importo também.';
  }

  setTimeout(() => pasteEl.focus(), 50);
}

function closeModal() {
  overlay.style.display = 'none';
  overlay.setAttribute('aria-hidden', 'true');
}

function showModalErr(msg) {
  if (!msg) {
    modalErr.style.display = 'none';
    modalErr.textContent = '';
    return;
  }
  modalErr.style.display = 'block';
  modalErr.textContent = msg;
}

// --------------------------- Import pipeline ---------------------------

function doImport(rawText) {
  showModalErr('');

  const text = (rawText ?? '').trim();
  if (!text) {
    showModalErr('Cole algum texto antes de importar.');
    return;
  }

  try {
    const parsed = parseTextSmart(text);

    const beforeCount = state.rows.length;

    // create/merge rows
    const { added, updated } = mergeMainRows(parsed.mainRows);

    // apply sadt statuses
    const { applied } = applySadt(parsed.sadtRows);

    state.lastImport = new Date().toISOString();
    persist();
    render();

    const totalImported = (parsed.mainRows?.length ?? 0) + (parsed.sadtRows?.length ?? 0);
    if (totalImported === 0) {
      showModalErr(`Não consegui reconhecer registros nesse formato. Linhas detectadas: ${parsed.debug.lines}. ` +
        `Se for texto de relatório (colunas alinhadas), cole 2–3 linhas completas de UM item para ajustar.`);
      return;
    }

    closeModal();

    toast(
      'Importação concluída',
      `Linhas lidas: ${parsed.debug.lines}. GUIAS: ${parsed.mainRows.length} (novas ${added}, atualizadas ${updated}). ` +
      `SADT: ${parsed.sadtRows.length} (aplicadas ${applied}). Total na tabela: ${state.rows.length} (antes ${beforeCount}).`
    );
  } catch (err) {
    console.error(err);
    showModalErr(`Erro ao importar: ${String(err?.message ?? err)}`);
  }
}

function mergeMainRows(newRows) {
  let added = 0;
  let updated = 0;

  for (const r of newRows) {
    const key = makeKey(r);
    const existing = state.rows.find(x => x.key === key);
    if (!existing) {
      state.rows.push({
        ...r,
        id: cryptoId(),
        key,
        createdAt: new Date().toISOString(),
      });
      added++;
      continue;
    }

    // Merge: preenche vazios, não destrói status manual
    const fields = ['remessa','guia','nome','exame','descricao','data','qtd','valor','fonte','situacaoGuia'];
    for (const f of fields) {
      const nv = r[f];
      if (nv === undefined || nv === null || nv === '') continue;
      if (f === 'valor' && !Number.isFinite(nv)) continue;
      if (f === 'qtd' && !Number.isFinite(nv)) continue;
      if (!existing[f] || existing[f] === '' || (f === 'valor' && existing[f] === 0) || (f === 'qtd' && existing[f] === 0)) {
        existing[f] = nv;
      }
    }

    updated++;
  }

  return { added, updated };
}

function applySadt(sadtRows) {
  let applied = 0;
  if (!Array.isArray(sadtRows) || sadtRows.length === 0) return { applied };

  const map = new Map();
  for (const s of sadtRows) {
    if (!s.guia) continue;
    // se houver duplicado, último ganha
    map.set(String(s.guia), s);
  }

  for (const row of state.rows) {
    const s = map.get(String(row.guia ?? ''));
    if (!s) continue;

    row.status = normalizeStatus(s.status);
    row.situacaoSadt = s.situacao ?? row.situacaoSadt;
    applied++;
  }

  return { applied };
}

// --------------------------- Parser (robusto) ---------------------------

function parseTextSmart(input) {
  let text = String(input ?? '');
  text = text.replace(/\u00A0/g, ' ');
  // normaliza SATD -> SADT
  text = text.replace(/\bSATD\b/gi, 'SADT');

  // se SADT vier grudado no fim de uma linha, joga pra nova linha
  text = text.replace(/([^\n])(\d+\s*-\s*SP\s*\/\s*SADT\b)/gi, '$1\n$2');
  text = text.replace(/([^\n])(SADT\s*-\s*\d+\s*-\s*SP\s*\/\s*SADT\b)/gi, '$1\n$2');

  const rawLines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(l => l.trimEnd())
    .filter(l => l.trim().length > 0);

  const sadtLines = [];
  const mainLines = [];

  for (const line of rawLines) {
    if (isSadtLine(line)) {
      sadtLines.push(line);
    } else {
      mainLines.push(line);
    }
  }

  const mainText = mainLines.join('\n');
  const sadtText = sadtLines.join('\n');

  const mainRows = parseMain(mainText);
  const sadtRows = parseSadt(sadtText);

  return {
    mainRows,
    sadtRows,
    debug: {
      lines: rawLines.length,
      hasTabs: text.includes('\t'),
      mainLines: mainLines.length,
      sadtLines: sadtLines.length,
    }
  };
}

function parseMain(text) {
  const t = (text ?? '').trim();
  if (!t) return [];

  const lines = t.split('\n').filter(Boolean);

  // Heurística 1: TSV/Excel
  const tabCount = lines.filter(l => l.includes('\t')).length;
  if (tabCount >= Math.max(1, Math.floor(lines.length * 0.3))) {
    return parseMainTSV(lines);
  }

  // Heurística 2: múltiplos espaços (relatório/portal)
  return parseMainReport(lines);
}

function parseMainTSV(lines) {
  const out = [];

  // pula cabeçalho se existir
  const startAt = (lines[0] && /N[ºo]\s*Guia|Situa[cç][aã]o\s+da\s+Guia|Remessa/i.test(lines[0])) ? 1 : 0;

  for (let i = startAt; i < lines.length; i++) {
    const line = lines[i];
    if (!line.includes('\t')) continue;

    const parts = line.split('\t').map(s => (s ?? '').trim());
    // descarta linhas pequenas
    if (parts.length < 6) continue;

    const guia = extractGuia(parts[0]);
    if (!guia) continue;

    const remessa = extractDigits(parts[2] ?? '');
    const nome = parts[9] ?? guessNameFromParts(parts);
    const descricao = parts[18] ?? '';

    const qtd = toNumber(parts[19] ?? '1');
    const valor = pickCurrencyFromParts(parts);

    const fonte = pickFonteFromParts(parts);
    const exame = pickExameFromParts(parts);

    const data = pickDateFromParts(parts) ?? '';
    const situacaoGuia = parts[1] ?? '';

    out.push({
      remessa,
      guia,
      nome,
      exame,
      descricao,
      data,
      qtd: Number.isFinite(qtd) ? qtd : 1,
      valor: Number.isFinite(valor) ? valor : 0,
      fonte,
      situacaoGuia,
      status: '',
      situacaoSadt: '',
    });
  }

  return out;
}

function parseMainReport(lines) {
  const out = [];

  // Agrupa por "início de registro": começa com 8–12 dígitos + data (dd/mm/aaaa)
  const blocks = [];
  let current = [];
  for (const line of lines) {
    const isStart = /^\d{8,12}\s+\d{2}\/\d{2}\/\d{4}\b/.test(line) || /\bRemessa:\b/i.test(line);
    if (isStart && current.length) {
      blocks.push(current);
      current = [];
    }
    current.push(line);
  }
  if (current.length) blocks.push(current);

  // se não achou blocos, trata tudo como um bloco só
  const useBlocks = blocks.length ? blocks : [lines];

  for (const block of useBlocks) {
    const blob = block.join(' \n ');

    const guia = extractGuia(blob);
    if (!guia) continue;

    const remessa = (() => {
      const m = blob.match(/\bRemessa\b[^\d]{0,20}(\d{5,})/i);
      return m ? m[1] : '';
    })();

    const valor = (() => {
      const matches = blob.match(/R\$\s*\d{1,3}(?:\.\d{3})*,\d{2}/g);
      if (!matches || matches.length === 0) return 0;
      return parseCurrencyBR(matches[matches.length - 1]);
    })();

    const fonte = (() => {
      const m = blob.match(/\b(GEAP|CNEN|SIASS)\b/i);
      return m ? m[1].toUpperCase() : '';
    })();

    const data = (() => {
      const dates = blob.match(/\b\d{2}\/\d{2}\/\d{4}\b/g);
      return dates?.length ? dates[dates.length - 1] : '';
    })();

    const nome = guessNameFromBlock(block);

    const exame = guessExameFromBlock(block);

    out.push({
      remessa,
      guia,
      nome,
      exame,
      descricao: '',
      data,
      qtd: 1,
      valor: Number.isFinite(valor) ? valor : 0,
      fonte,
      situacaoGuia: guessSituacaoGuia(block),
      status: '',
      situacaoSadt: '',
    });
  }

  return out;
}

function parseSadt(text) {
  const t = (text ?? '').trim();
  if (!t) return [];

  const lines = t.split('\n').filter(Boolean);
  const out = [];

  for (const line of lines) {
    if (!isSadtLine(line)) continue;

    const parts = line.includes('\t')
      ? line.split('\t').map(s => (s ?? '').trim())
      : line.split(/\s{2,}/).map(s => (s ?? '').trim());

    const guia = (() => {
      // geralmente é a 2ª coluna
      const cand = extractDigits(parts[1] ?? '');
      if (cand && cand.length >= 8 && !isAllNines(cand)) return cand;
      // fallback: pega primeiro 8–12 dígitos que não seja 999...
      const m = line.match(/\b\d{8,12}\b/g);
      if (!m) return '';
      const pick = m.find(x => !isAllNines(x));
      return pick ?? '';
    })();

    if (!guia) continue;

    const status = normalizeStatus(parts[parts.length - 1] ?? '');
    const situacao = parts.length >= 2 ? (parts[parts.length - 2] ?? '') : '';
    const nome = parts[3] ?? '';

    out.push({ guia, status, situacao, nome });
  }

  return out;
}

// --------------------------- Render ---------------------------

function render() {
  const { filtered, totals, remessas } = computeView();

  // KPIs
  document.getElementById('kpis').innerHTML = `
    <div class="kpi">
      <div class="l">Itens na tabela</div>
      <div class="v">${state.rows.length}</div>
      <div class="s">Filtrados: ${filtered.length}</div>
    </div>
    <div class="kpi">
      <div class="l">Total (R$)</div>
      <div class="v">${formatCurrencyBR(totals.total)}</div>
      <div class="s">Somatório do campo Valor</div>
    </div>
    <div class="kpi">
      <div class="l">Pago (R$)</div>
      <div class="v">${formatCurrencyBR(totals.pago)}</div>
      <div class="s">Status SADT = Pago</div>
    </div>
    <div class="kpi">
      <div class="l">Aberto (R$)</div>
      <div class="v">${formatCurrencyBR(totals.aberto)}</div>
      <div class="s">Total - Pago</div>
    </div>
  `;

  // Filters
  document.getElementById('search').value = state.q ?? '';

  const remSel = document.getElementById('remessaSelect');
  const remOptions = ['ALL', ...remessas.map(r => r.remessa).filter(Boolean)];
  remSel.innerHTML = remOptions.map(r => `<option value="${escapeHtml(r)}">${r === 'ALL' ? 'Todas remessas' : r}</option>`).join('');
  remSel.value = remOptions.includes(state.remessaFilter) ? state.remessaFilter : 'ALL';

  // statusSelect value maintained by browser

  // Table
  const tbody = document.getElementById('tbody');
  tbody.innerHTML = filtered.map(r => {
    const statusChip = r.status ? `<span class="chip ${statusClass(r.status)}">${escapeHtml(r.status)}</span>` : `<span class="chip">SEM</span>`;
    return `
      <tr>
        <td><div class="edit" contenteditable data-field="remessa" data-id="${r.id}">${escapeHtml(r.remessa ?? '')}</div></td>
        <td><div class="edit" contenteditable data-field="guia" data-id="${r.id}">${escapeHtml(r.guia ?? '')}</div></td>
        <td><div class="edit" contenteditable data-field="nome" data-id="${r.id}">${escapeHtml(r.nome ?? '')}</div></td>
        <td><div class="edit" contenteditable data-field="exame" data-id="${r.id}">${escapeHtml(r.exame ?? '')}</div></td>
        <td><div class="edit" contenteditable data-field="descricao" data-id="${r.id}">${escapeHtml(r.descricao ?? '')}</div></td>
        <td><div class="edit" contenteditable data-field="data" data-id="${r.id}">${escapeHtml(r.data ?? '')}</div></td>
        <td><div class="edit" contenteditable data-field="qtd" data-id="${r.id}">${escapeHtml(String(r.qtd ?? ''))}</div></td>
        <td><div class="edit" contenteditable data-field="valor" data-id="${r.id}">${escapeHtml(formatCurrencyBR(r.valor ?? 0))}</div></td>
        <td><div class="edit" contenteditable data-field="fonte" data-id="${r.id}">${escapeHtml(r.fonte ?? '')}</div></td>
        <td>${statusChip}</td>
      </tr>
    `;
  }).join('');
}

function computeView() {
  const q = norm(state.q ?? '');

  let rows = [...state.rows];

  if (state.remessaFilter && state.remessaFilter !== 'ALL') {
    rows = rows.filter(r => String(r.remessa ?? '') === String(state.remessaFilter));
  }

  if (state.statusFilter && state.statusFilter !== 'ALL') {
    if (state.statusFilter === 'SEM') {
      rows = rows.filter(r => !r.status);
    } else {
      rows = rows.filter(r => norm(r.status ?? '') === norm(state.statusFilter));
    }
  }

  if (q) {
    rows = rows.filter(r => {
      const hay = norm([
        r.remessa, r.guia, r.nome, r.exame, r.descricao, r.data, r.fonte, r.status, r.situacaoGuia, r.situacaoSadt
      ].filter(Boolean).join(' | '));
      return hay.includes(q);
    });
  }

  // Totals on full dataset (not filtered) — plus filtered if needed
  const totalsAll = sumTotals(state.rows);
  const remessas = groupByRemessa(state.rows);

  return { filtered: rows, totals: totalsAll, remessas };
}

function sumTotals(rows) {
  const total = rows.reduce((a, r) => a + (Number.isFinite(r.valor) ? r.valor : 0), 0);
  const pago = rows.reduce((a, r) => a + (norm(r.status) === 'PAGO' ? (Number.isFinite(r.valor) ? r.valor : 0) : 0), 0);
  return { total, pago, aberto: total - pago };
}

function groupByRemessa(rows) {
  const map = new Map();
  for (const r of rows) {
    const k = String(r.remessa ?? '').trim();
    if (!k) continue;
    if (!map.has(k)) map.set(k, { remessa: k, total: 0, pago: 0, count: 0 });
    const agg = map.get(k);
    agg.count++;
    agg.total += Number.isFinite(r.valor) ? r.valor : 0;
    if (norm(r.status) === 'PAGO') agg.pago += Number.isFinite(r.valor) ? r.valor : 0;
  }
  return [...map.values()].sort((a, b) => a.remessa.localeCompare(b.remessa));
}

// --------------------------- Export / Import JSON ---------------------------

function exportJSON() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    rows: state.rows,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `guias_export_${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function importJSONFile(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.rows)) throw new Error('JSON inválido: esperado { rows: [...] }');
    state.rows = data.rows;
    state.lastImport = new Date().toISOString();
    persist();
    render();
    toast('JSON importado', `Registros carregados: ${state.rows.length}`);
  } catch (err) {
    toast('Erro', String(err?.message ?? err));
  }
}

// --------------------------- Utilities ---------------------------

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function cryptoId() {
  // evita depender de crypto.randomUUID (compat)
  const s = Math.random().toString(16).slice(2);
  const t = Date.now().toString(16);
  return `${t}-${s}`;
}

function norm(v) {
  return String(v ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim();
}

function escapeHtml(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function toNumber(x) {
  const s = String(x ?? '').replace(/[^0-9.,-]/g, '').trim();
  if (!s) return 0;
  // se tem vírgula, considera decimal
  const hasComma = s.includes(',');
  let t = s;
  if (hasComma) {
    t = t.replace(/\./g, '').replace(',', '.');
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
}

function parseCurrencyBR(x) {
  const s = String(x ?? '').trim();
  if (!s) return 0;
  const cleaned = s
    .replace(/R\$/gi, '')
    .replace(/\s/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function formatCurrencyBR(v) {
  const n = Number.isFinite(v) ? v : 0;
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);
}

function toast(title, msg) {
  const el = document.getElementById('toast');
  const t = document.getElementById('toastT');
  const m = document.getElementById('toastM');
  t.textContent = title;
  m.textContent = msg;
  el.style.display = 'block';
  clearTimeout(el._tm);
  el._tm = setTimeout(() => (el.style.display = 'none'), 5200);
}

function isSadtLine(line) {
  const l = String(line ?? '');
  return /\bSADT\b/i.test(l) || /SP\s*\/\s*SADT/i.test(l);
}

function extractDigits(s) {
  const m = String(s ?? '').match(/\d+/g);
  return m ? m.join('') : '';
}

function isAllNines(s) {
  const x = String(s ?? '');
  return x.length >= 8 && /^9+$/.test(x);
}

function extractGuia(text) {
  const s = String(text ?? '');

  // caso "GUIA - 237..."
  const m1 = s.match(/\bGUIA\b\s*[-–—]*\s*(\d{8,12})/i);
  if (m1) return m1[1];

  // 8–12 dígitos (evita tudo 9)
  const m2 = s.match(/\b\d{8,12}\b/g);
  if (!m2) return '';
  const pick = m2.find(x => !isAllNines(x));
  return pick ?? '';
}

function pickCurrencyFromParts(parts) {
  for (let i = parts.length - 1; i >= 0; i--) {
    if (/R\$/.test(parts[i])) return parseCurrencyBR(parts[i]);
  }
  // fallback: último número com vírgula decimal
  for (let i = parts.length - 1; i >= 0; i--) {
    if (/\d,\d{2}\b/.test(parts[i])) return parseCurrencyBR(parts[i]);
  }
  return 0;
}

function pickFonteFromParts(parts) {
  const m = parts.find(p => /\b(GEAP|CNEN|SIASS)\b/i.test(p));
  return m ? m.toUpperCase() : (parts[21] ?? '');
}

function pickExameFromParts(parts) {
  // geralmente a nomenclatura correta vem depois da fonte
  const fonteIdx = parts.findIndex(p => /\b(GEAP|CNEN|SIASS)\b/i.test(p));
  if (fonteIdx >= 0) {
    const cand = parts[fonteIdx + 1] ?? '';
    if (cand && !/^R\$/.test(cand)) return cand;
  }
  return parts[22] ?? parts[23] ?? '';
}

function pickDateFromParts(parts) {
  // prioriza data atendimento
  const dateRe = /\b\d{1,2}\/\d{1,2}\/\d{4}\b/;
  const found = parts.find(p => dateRe.test(p));
  return found ?? '';
}

function guessNameFromParts(parts) {
  // tenta achar o maior campo em CAPS
  const candidates = parts.filter(p => /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(p) && p.length >= 8);
  candidates.sort((a, b) => b.length - a.length);
  return candidates[0] ?? '';
}

function guessNameFromBlock(lines) {
  // tenta achar linha com identificador tipo 2672.C861...
  const idx = lines.findIndex(l => /[0-9A-F]{2,4}(?:\.[0-9A-F]{2,4}){3,}/i.test(l));
  if (idx >= 0) {
    const line = lines[idx];
    const idMatch = line.match(/([0-9A-F]{2,4}(?:\.[0-9A-F]{2,4}){3,})/i);
    const after = idMatch ? line.split(idMatch[1])[1].trim() : line.trim();
    let name = after;
    const next = lines[idx + 1] ?? '';
    // se próxima linha parece continuação de nome (sem números)
    if (next && /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ'\s-]+$/.test(next.trim()) && next.trim().length <= 40) {
      name = `${name} ${next.trim()}`.trim();
    }
    return name.trim();
  }

  // fallback: pega primeira linha que tenha muitas letras e poucos números
  const cand = lines.find(l => /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(l) && !/\d{2}\/\d{2}\/\d{4}/.test(l) && l.length >= 10);
  return (cand ?? '').trim();
}

function guessExameFromBlock(lines) {
  const blob = lines.join(' \n ');
  const fonteMatch = blob.match(/\b(GEAP|CNEN|SIASS)\b/i);
  if (!fonteMatch) return '';
  const fonte = fonteMatch[1].toUpperCase();
  const afterFonte = blob.split(new RegExp(`\\b${fonte}\\b`, 'i'))[1] ?? '';
  // pega até 120 chars e corta em " -  " de detalhes
  let exam = afterFonte.trim();
  exam = exam.replace(/\s{2,}/g, ' ');
  exam = exam.slice(0, 120);
  return exam;
}

function guessSituacaoGuia(lines) {
  const blob = lines.join(' ');
  if (/em\s+edi[cç][aã]o/i.test(blob)) return 'Guia em edição';
  if (/pronta\s+para\s+cobran[cç]a/i.test(blob)) return 'Guia pronta para cobrança';
  return '';
}

function normalizeStatus(s) {
  const v = norm(s);
  if (!v) return '';
  if (v.includes('pago')) return 'PAGO';
  if (v.includes('auditoria')) return 'EM AUDITORIA';
  if (v.includes('devolv')) return 'DEVOLVIDA';
  return s.toUpperCase();
}

function makeKey(r) {
  // chave de dedupe: guia + remessa + exame + valor + data
  return [
    String(r.guia ?? ''),
    String(r.remessa ?? ''),
    norm(r.exame ?? ''),
    String(Number.isFinite(r.valor) ? r.valor.toFixed(2) : '0.00'),
    String(r.data ?? ''),
  ].join('|');
}

function statusClass(status) {
  const s = norm(status);
  if (s === 'pago') return 'good';
  if (s === 'em auditoria') return 'warn';
  if (s === 'devolvida') return 'bad';
  return '';
}

