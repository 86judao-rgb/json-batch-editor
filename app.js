// ═══════════════════════════════════════
// STATE
// ═══════════════════════════════════════
const S = {
  files: [],        // [{name, data, selected, _sourceFile?, _sourceIndex?}]
  columns: [],      // top-level field names
  editingCell: null,
  // Nested/expand mode
  nested: null      // null = flat mode; { ri, field, columns } = expanded
};

// ═══════════════════════════════════════
// FILE UPLOAD
// ═══════════════════════════════════════
document.getElementById('fileInput').addEventListener('change', e => loadFiles(e.target.files));

const mainEl = document.getElementById('main');
const dropOv = document.getElementById('dropOv');
mainEl.addEventListener('dragover', e => { e.preventDefault(); dropOv.classList.add('show'); });
mainEl.addEventListener('dragleave', e => { if (!mainEl.contains(e.relatedTarget)) dropOv.classList.remove('show'); });
mainEl.addEventListener('drop', e => {
  e.preventDefault(); dropOv.classList.remove('show');
  loadFiles(Array.from(e.dataTransfer.files).filter(f => f.name.endsWith('.json')));
});

function parseJsonFile(text, fileName) {
  const trimmed = text.trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      if (parsed.length === 0) return [];
      if (typeof parsed[0] === 'object' && parsed[0] !== null && !Array.isArray(parsed[0])) {
        const base = fileName.replace(/\.json$/i, '');
        return parsed.map((item, i) => ({
          name: `${base}__${i + 1}.json`, data: item, selected: true,
          _sourceFile: fileName, _sourceIndex: i
        }));
      }
      return [{ name: fileName, data: parsed, selected: true }];
    }
    if (typeof parsed === 'object' && parsed !== null)
      return [{ name: fileName, data: parsed, selected: true }];
    return [{ name: fileName, data: parsed, selected: true }];
  } catch(e) {
    // Try NDJSON
    const lines = trimmed.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    const records = [];
    let ok = true;
    lines.forEach(line => { try { records.push(JSON.parse(line)); } catch(e2) { ok = false; } });
    if (ok && records.length > 0) {
      const base = fileName.replace(/\.json$/i, '');
      if (records.length === 1) return [{ name: fileName, data: records[0], selected: true }];
      return records.map((item, i) => ({
        name: `${base}__${i + 1}.json`, data: item, selected: true,
        _sourceFile: fileName, _sourceIndex: i
      }));
    }
    return null;
  }
}

function loadFiles(files) {
  let loaded = 0;
  const total = Array.from(files).length;
  Array.from(files).forEach(file => {
    const reader = new FileReader();
    reader.onload = e => {
      const records = parseJsonFile(e.target.result, file.name);
      if (records === null) {
        toast('解析失败：' + file.name, true);
      } else {
        const isComposite = records.length > 1;
        let added = 0;
        records.forEach(rec => {
          if (!S.files.find(f => f.name === rec.name)) { S.files.push(rec); added++; }
        });
        if (isComposite && added > 0) toast(`「${file.name}」已拆分为 ${added} 条记录`);
      }
      loaded++;
      if (loaded === total) { rebuildColumns(); renderTable(); updateStats(); }
    };
    reader.readAsText(file);
  });
}

// ═══════════════════════════════════════
// DETECT ARRAY FIELDS (for expand button)
// ═══════════════════════════════════════
function getArrayFields(data) {
  return Object.keys(data).filter(k => Array.isArray(data[k]) && data[k].length > 0
    && typeof data[k][0] === 'object' && data[k][0] !== null);
}

// ═══════════════════════════════════════
// COLUMNS
// ═══════════════════════════════════════
function rebuildColumns() {
  const seen = new Set(S.columns);
  S.files.forEach(f => {
    Object.keys(f.data).forEach(k => { if (!seen.has(k)) { seen.add(k); S.columns.push(k); } });
  });
}

function rebuildNestedColumns(ri, field) {
  const arr = S.files[ri].data[field];
  const seen = new Set();
  arr.forEach(item => { if (typeof item === 'object' && item) Object.keys(item).forEach(k => seen.add(k)); });
  return Array.from(seen);
}

// ═══════════════════════════════════════
// EXPAND / COLLAPSE NESTED ARRAY
// ═══════════════════════════════════════
function expandField(ri, field) {
  if (S.editingCell) commitEdit();
  const cols = rebuildNestedColumns(ri, field);
  S.nested = { ri, field, columns: cols };
  renderTable();
  updateStats();
}

function collapseNested() {
  if (S.editingCell) commitEdit();
  S.nested = null;
  renderTable();
  updateStats();
}

// ═══════════════════════════════════════
// RENDER TABLE
// ═══════════════════════════════════════
function renderTable() {
  const hasFiles = S.files.length > 0;
  document.getElementById('emptyState').classList.toggle('hidden', hasFiles);
  document.getElementById('tblWrap').classList.toggle('show', hasFiles);
  // nested banner
  let banner = document.getElementById('nestedBanner');
  if (S.nested) {
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'nestedBanner';
      banner.className = 'nested-banner';
      document.getElementById('tblWrap').before(banner);
    }
    const f = S.files[S.nested.ri];
    const arr = f.data[S.nested.field];
    banner.innerHTML = `<span>展开模式：<b>${f.name}</b> → <b style="color:var(--accent)">${S.nested.field}</b>（共 ${arr.length} 项）</span><button class="nbtn" onclick="collapseNested()">← 返回主视图</button>`;
  } else if (banner) {
    banner.remove();
  }
  if (!hasFiles) return;
  if (S.nested) {
    renderNestedHead();
    renderNestedBody();
  } else {
    renderHead();
    renderBody();
  }
}

function renderHead() {
  const cols = S.columns;
  document.getElementById('thead').innerHTML = `<tr>
    <th><div class="th-in th-chk"><input type="checkbox" class="chk" id="chkAll" onchange="toggleAll(this.checked)"></div></th>
    <th><div class="th-in th-fn"><span class="th-lbl">文件名</span></div></th>
    ${cols.map((c, i) => `<th id="col-th-${i}"><div class="th-in" onclick="openFillModal(${i})"><span class="th-lbl" title="${c}">${c}</span><span class="th-edit">⬇ 批量填充</span></div></th>`).join('')}
  </tr>`;
}

function renderBody() {
  document.getElementById('tbody').innerHTML = S.files.map((f, ri) => {
    const cells = S.columns.map((col, ci) => {
      const val = f.data.hasOwnProperty(col) ? f.data[col] : undefined;
      const isExpandable = Array.isArray(val) && val.length > 0
        && typeof val[0] === 'object' && val[0] !== null;
      const expandBtn = isExpandable
        ? `<button class="expand-btn" onclick="event.stopPropagation();expandField(${ri},'${col}')">⊞ 展开 ${val.length} 项</button>`
        : '';
      return `<td><div class="cell ${isExpandable ? 'v-arr' : cellClass(val)}" onclick="${isExpandable ? '' : `startEdit(${ri},${ci},this)`}" data-row="${ri}" data-col="${ci}">${displayVal(val)}${expandBtn}</div></td>`;
    }).join('');
    const srcBadge = f._sourceFile
      ? `<span style="font-size:9px;padding:1px 5px;border-radius:3px;background:rgba(0,212,170,0.12);color:var(--accent);border:1px solid rgba(0,212,170,0.3);margin-left:5px;font-family:'JetBrains Mono',monospace;">#${f._sourceIndex + 1}</span>` : '';
    const displayName = f._sourceFile || f.name;
    return `<tr id="row-${ri}" class="${f.selected ? 'sel' : ''}">
      <td class="td-chk"><input type="checkbox" class="chk" ${f.selected ? 'checked' : ''} onchange="toggleRow(${ri},this.checked)"></td>
      <td class="td-fn"><div class="fn-in"><div class="fdot"></div>${displayName}${srcBadge}</div></td>
      ${cells}
    </tr>`;
  }).join('');
}

// ─── Nested mode rendering ─────────────────────────────────────────────
function renderNestedHead() {
  const cols = S.nested.columns;
  document.getElementById('thead').innerHTML = `<tr>
    <th><div class="th-in th-chk"></div></th>
    <th><div class="th-in th-fn"><span class="th-lbl">#</span></div></th>
    ${cols.map(c => `<th><div class="th-in"><span class="th-lbl" title="${c}">${c}</span></div></th>`).join('')}
  </tr>`;
}

function renderNestedBody() {
  const { ri, field, columns } = S.nested;
  const arr = S.files[ri].data[field];
  document.getElementById('tbody').innerHTML = arr.map((item, si) => {
    const cells = columns.map((col, ci) => {
      const val = item.hasOwnProperty(col) ? item[col] : undefined;
      return `<td><div class="cell ${cellClass(val)}" onclick="startNestedEdit(${si},${ci},this)" data-nrow="${si}" data-ncol="${ci}">${displayVal(val)}</div></td>`;
    }).join('');
    return `<tr id="nrow-${si}" class="child-row">
      <td class="td-chk"></td>
      <td class="td-fn"><div class="fn-in"><div class="fdot"></div>[${si}]</div></td>
      ${cells}
    </tr>`;
  }).join('');
}

// ─── Nested cell editing ──────────────────────────────────────────────
function startNestedEdit(si, ci, el) {
  if (S.editingCell) commitEdit();
  S.editingCell = { nested: true, si, ci, el };
  const { ri, field, columns } = S.nested;
  const val = S.files[ri].data[field][si][columns[ci]];
  const raw = (val === undefined || val === null) ? '' :
    (Array.isArray(val) || typeof val === 'object') ? JSON.stringify(val) : String(val);
  el.classList.add('editing');
  el.innerHTML = `<input id="activeInput" value="${escHtml(raw)}" autocomplete="off">`;
  const inp = el.querySelector('input');
  inp.focus(); inp.select();
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { commitEdit(); e.preventDefault(); }
    if (e.key === 'Escape') { cancelEdit(); e.preventDefault(); }
    if (e.key === 'Tab') {
      e.preventDefault(); commitEdit();
      const nextCi = e.shiftKey ? ci - 1 : ci + 1;
      if (nextCi >= 0 && nextCi < columns.length) {
        const nextEl = document.querySelector(`[data-nrow="${si}"][data-ncol="${nextCi}"]`);
        if (nextEl) startNestedEdit(si, nextCi, nextEl);
      }
    }
  });
}

function commitEdit() {
  if (!S.editingCell) return;
  if (S.editingCell.nested) {
    const { si, ci, el } = S.editingCell;
    const inp = el.querySelector('input');
    if (!inp) { S.editingCell = null; return; }
    const { ri, field, columns } = S.nested;
    const col = columns[ci];
    const newVal = parseInputVal(inp.value.trim(), S.files[ri].data[field][si][col]);
    S.files[ri].data[field][si][col] = newVal;
    el.classList.remove('editing');
    el.className = 'cell ' + cellClass(newVal);
    el.innerHTML = displayVal(newVal);
    el.setAttribute('onclick', `startNestedEdit(${si},${ci},this)`);
    S.editingCell = null;
    return;
  }
  const { ri, ci, el } = S.editingCell;
  const inp = el.querySelector('input');
  if (!inp) { S.editingCell = null; return; }
  const col = S.columns[ci];
  const newVal = parseInputVal(inp.value.trim(), S.files[ri].data[col]);
  S.files[ri].data[col] = newVal;
  el.classList.remove('editing');
  el.className = 'cell ' + cellClass(newVal);
  el.innerHTML = displayVal(newVal);
  el.setAttribute('onclick', `startEdit(${ri},${ci},this)`);
  S.editingCell = null;
  updateStats();
}

function cancelEdit() {
  if (!S.editingCell) return;
  if (S.editingCell.nested) {
    const { si, ci, el } = S.editingCell;
    const { ri, field, columns } = S.nested;
    const val = S.files[ri].data[field][si][columns[ci]];
    el.classList.remove('editing');
    el.className = 'cell ' + cellClass(val);
    el.innerHTML = displayVal(val);
    S.editingCell = null;
    return;
  }
  const { ri, ci, el } = S.editingCell;
  const val = S.files[ri].data[S.columns[ci]];
  el.classList.remove('editing');
  el.className = 'cell ' + cellClass(val);
  el.innerHTML = displayVal(val);
  S.editingCell = null;
}

function cellClass(val) {
  if (val === undefined || val === null) return 'v-null';
  if (typeof val === 'boolean') return 'v-bool';
  if (typeof val === 'number') return 'v-num';
  if (Array.isArray(val)) return 'v-arr';
  if (typeof val === 'object') return 'v-obj';
  return 'v-str';
}

function displayVal(val) {
  if (val === undefined) return '<i style="color:var(--t3)">—</i>';
  if (val === null) return '<i>null</i>';
  if (Array.isArray(val)) return `[<span class="collapse-indicator">${val.length} items</span>]`;
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function startEdit(ri, ci, el) {
  if (S.editingCell) commitEdit();
  S.editingCell = { ri, ci, el };
  const val = S.files[ri].data[S.columns[ci]];
  const raw = (val === undefined || val === null) ? '' :
    (Array.isArray(val) || typeof val === 'object') ? JSON.stringify(val) : String(val);
  el.classList.add('editing');
  el.innerHTML = `<input id="activeInput" value="${escHtml(raw)}" autocomplete="off">`;
  const inp = el.querySelector('input');
  inp.focus(); inp.select();
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { commitEdit(); e.preventDefault(); }
    if (e.key === 'Escape') { cancelEdit(); e.preventDefault(); }
    if (e.key === 'Tab') {
      e.preventDefault(); commitEdit();
      const nextCi = e.shiftKey ? ci - 1 : ci + 1;
      if (nextCi >= 0 && nextCi < S.columns.length) {
        const nextEl = document.querySelector(`[data-row="${ri}"][data-col="${nextCi}"]`);
        if (nextEl) startEdit(ri, nextCi, nextEl);
      }
    }
  });
}

function parseInputVal(raw, oldVal) {
  if (raw === '') return '';
  if (raw === 'null') return null;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if ((raw.startsWith('[') && raw.endsWith(']')) || (raw.startsWith('{') && raw.endsWith('}'))) {
    try { return JSON.parse(raw); } catch(e) {}
  }
  if (typeof oldVal === 'number' && !isNaN(Number(raw))) return Number(raw);
  if (!isNaN(Number(raw)) && raw !== '') return Number(raw);
  return raw;
}

function escHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

document.addEventListener('mousedown', e => {
  if (S.editingCell && !S.editingCell.el.contains(e.target)) commitEdit();
});

// ═══════════════════════════════════════
// SELECTION
// ═══════════════════════════════════════
function toggleRow(ri, checked) {
  S.files[ri].selected = checked;
  document.getElementById(`row-${ri}`).classList.toggle('sel', checked);
  updateStats();
}

function toggleAll(checked) {
  S.files.forEach((f, i) => {
    f.selected = checked;
    const row = document.getElementById(`row-${i}`);
    if (row) { row.classList.toggle('sel', checked); const chk = row.querySelector('.chk'); if (chk) chk.checked = checked; }
  });
  updateStats();
}

function selectAll(v) {
  const chkAll = document.getElementById('chkAll');
  if (chkAll) chkAll.checked = v;
  toggleAll(v);
}

// ═══════════════════════════════════════
// STATS
// ═══════════════════════════════════════
function updateStats() {
  document.getElementById('statFiles').textContent = S.files.length;
  document.getElementById('statSel').textContent = S.nested
    ? `展开: ${S.files[S.nested.ri].data[S.nested.field].length} 项`
    : S.files.filter(f => f.selected).length;
  document.getElementById('statCols').textContent = S.nested ? S.nested.columns.length : S.columns.length;
}

// ═══════════════════════════════════════
// BATCH FILL MODAL
// ═══════════════════════════════════════
let fillColIdx = -1;
let fillTags = [];

function openFillModal(ci) {
  fillColIdx = ci; fillTags = [];
  document.getElementById('fillColName').textContent = S.columns[ci];
  document.getElementById('fillType').value = 'string';
  document.getElementById('fillVal').value = '';
  renderFillTags(); onFillTypeChange();
  openModal('fillOverlay');
  setTimeout(() => document.getElementById('fillVal').focus(), 150);
}

function onFillTypeChange() {
  const t = document.getElementById('fillType').value;
  document.getElementById('fillValWrap').style.display  = (t === 'string' || t === 'number') ? '' : 'none';
  document.getElementById('fillBoolWrap').style.display = t === 'boolean' ? '' : 'none';
  document.getElementById('fillArrWrap').style.display  = t === 'array'   ? '' : 'none';
}

function addFillTag() {
  const inp = document.getElementById('fillTagInput');
  const v = inp.value.trim();
  if (v) { fillTags.push(v); inp.value = ''; renderFillTags(); }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && document.activeElement.id === 'fillTagInput') addFillTag();
});

function renderFillTags() {
  document.getElementById('fillTags').innerHTML = fillTags
    .map((t, i) => `<span class="tag">${escHtml(t)}<span class="tag-x" onclick="fillTags.splice(${i},1);renderFillTags()">×</span></span>`).join('');
}

function confirmFill() {
  const type = document.getElementById('fillType').value;
  let val;
  if (type === 'null')         { val = null; }
  else if (type === 'boolean') { val = document.getElementById('fillBool').value === 'true'; }
  else if (type === 'array')   { val = [...fillTags]; }
  else if (type === 'number')  {
    val = Number(document.getElementById('fillVal').value);
    if (isNaN(val)) { toast('请输入有效数字', true); return; }
  } else { val = document.getElementById('fillVal').value; }
  const col = S.columns[fillColIdx];
  let count = 0;
  S.files.forEach((f, ri) => {
    if (!f.selected) return;
    f.data[col] = Array.isArray(val) ? [...val] : val;
    const cellEl = document.querySelector(`[data-row="${ri}"][data-col="${fillColIdx}"]`);
    if (cellEl) { cellEl.className = 'cell ' + cellClass(val); cellEl.innerHTML = displayVal(val); }
    count++;
  });
  closeModal('fillOverlay');
  toast(`已填充 ${count} 行的「${col}」字段`);
  updateStats();
}

// ═══════════════════════════════════════
// ADD / DELETE COLUMN
// ═══════════════════════════════════════
function openAddColModal() {
  if (S.files.length === 0) { toast('请先上传文件', true); return; }
  document.getElementById('newColName').value = '';
  document.getElementById('newColDefault').value = '';
  openModal('addColOverlay');
  setTimeout(() => document.getElementById('newColName').focus(), 150);
}

function confirmAddCol() {
  const name = document.getElementById('newColName').value.trim();
  if (!name) { toast('请输入字段名', true); return; }
  if (S.columns.includes(name)) { toast('字段已存在', true); return; }
  const def = document.getElementById('newColDefault').value;
  S.columns.push(name);
  S.files.forEach(f => { f.data[name] = def; });
  closeModal('addColOverlay');
  renderTable(); updateStats();
  toast(`已添加字段「${name}」`);
}

function openDelColModal() {
  if (S.columns.length === 0) { toast('没有可删除的字段', true); return; }
  document.getElementById('delColSel').innerHTML = S.columns.map(c => `<option value="${c}">${c}</option>`).join('');
  openModal('delColOverlay');
}

function confirmDelCol() {
  const col = document.getElementById('delColSel').value;
  S.columns = S.columns.filter(c => c !== col);
  S.files.forEach(f => delete f.data[col]);
  closeModal('delColOverlay');
  renderTable(); updateStats();
  toast(`已删除字段「${col}」`);
}

// ═══════════════════════════════════════
// EXPORT
// ═══════════════════════════════════════
async function exportSelected(format) {
  const sel = S.files.filter(f => f.selected);
  if (sel.length === 0) { toast('请先勾选要导出的文件', true); return; }
  const ts = new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  if (format === 'jsonl') {
    const content = sel.map(f => JSON.stringify(f.data, null, 2)).join('\n');
    download(new Blob([content], {type:'application/json'}), sel.length === 1 ? sel[0].name : `export_${ts}.json`);
    toast(`已导出 ${sel.length} 个文件`);
  } else {
    if (!window.JSZip) { toast('JSZip 加载失败', true); return; }
    if (sel.length === 1) {
      download(new Blob([JSON.stringify(sel[0].data, null, 2)], {type:'application/json'}), sel[0].name);
      toast(`已导出：${sel[0].name}`); return;
    }
    const zip = new JSZip();
    sel.forEach(f => zip.file(f.name, JSON.stringify(f.data, null, 2)));
    download(await zip.generateAsync({type:'blob', compression:'DEFLATE'}), `json_export_${ts}.zip`);
    toast(`已打包导出 ${sel.length} 个文件`);
  }
}

async function exportMerged() {
  const sel = S.files.filter(f => f.selected);
  if (sel.length === 0) { toast('请先勾选要导出的文件', true); return; }
  const ts = new Date().toISOString().slice(0,19).replace(/[:T]/g,'-');
  const groups = {};
  sel.forEach(f => { const key = f._sourceFile || f.name; if (!groups[key]) groups[key] = []; groups[key].push(f); });
  const groupKeys = Object.keys(groups);
  if (groupKeys.length === 1 && groups[groupKeys[0]].length === 1) {
    const f = groups[groupKeys[0]][0];
    download(new Blob([JSON.stringify(f.data, null, 2)], {type:'application/json'}), f._sourceFile || f.name);
    toast(`已导出：${f._sourceFile || f.name}`); return;
  }
  if (groupKeys.length === 1) {
    const key = groupKeys[0];
    download(new Blob([groups[key].map(f => JSON.stringify(f.data)).join('\n')], {type:'application/json'}), key);
    toast(`已合并导出 ${groups[key].length} 条记录 → ${key}`);
  } else {
    if (!window.JSZip) { toast('JSZip 加载失败', true); return; }
    const zip = new JSZip();
    groupKeys.forEach(key => {
      const recs = groups[key];
      zip.file(key, recs.length === 1 && !recs[0]._sourceFile ? JSON.stringify(recs[0].data, null, 2) : recs.map(f => JSON.stringify(f.data)).join('\n'));
    });
    download(await zip.generateAsync({type:'blob', compression:'DEFLATE'}), `merged_export_${ts}.zip`);
    toast(`已合并导出 ${groupKeys.length} 个文件`);
  }
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(a.href);
}

// ═══════════════════════════════════════
// RESET
// ═══════════════════════════════════════
function resetAll() {
  if (S.files.length > 0 && !confirm('确定清空所有数据？')) return;
  S.files = []; S.columns = []; S.editingCell = null; S.nested = null;
  document.getElementById('fileInput').value = '';
  const banner = document.getElementById('nestedBanner');
  if (banner) banner.remove();
  renderTable(); updateStats();
}

// ═══════════════════════════════════════
// MODAL HELPERS
// ═══════════════════════════════════════
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

document.querySelectorAll('.overlay').forEach(ov => {
  ov.addEventListener('click', e => { if (e.target === ov) ov.classList.remove('open'); });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.overlay.open').forEach(ov => ov.classList.remove('open'));
    if (S.editingCell) cancelEdit();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); exportSelected('zip'); }
});

// ═══════════════════════════════════════
// TOAST
// ═══════════════════════════════════════
function toast(msg, isErr = false) {
  const el = document.createElement('div');
  el.className = 'toast' + (isErr ? ' err' : '');
  el.textContent = msg;
  document.getElementById('toastWrap').appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

// init
updateStats();