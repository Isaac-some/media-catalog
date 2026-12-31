'use strict';
// 每个单元格只提供一个值，不把单元格内容当作搜索指令。整列是一个可移除的条件。
const csvFields = {
  show: '片名', person: '演员', role: '角色', episodeTitle: '集名',
  file: '原件编号', work: '作品号', tmdb: 'TMDB 编号', imdb: 'IMDb 编号',
};
// 表头逐字比对界面字段名。数据值仅去除首尾空白，不使用普通搜索的分词和归一化。
const csvHeaders = new Map(Object.entries(csvFields).map(([key, name]) => [name, key]));

// 精确匹配按字段查表。表由本地目录构建，文件里的其他列不参与匹配。
const csvIndexes = new Map();
function csvIndex(field) {
  if (csvIndexes.has(field)) return csvIndexes.get(field);
  const index = new Map();
  function put(value, row) {
    const key = String(value ?? '').trim();
    if (!key) return;
    if (!index.has(key)) index.set(key, new Set());
    index.get(key).add(row);
  }
  if (['work','tmdb','imdb'].includes(field)) {
    for (const n of field === 'work' ? works : DATA.nodes) {
      const value = field === 'work' ? expNodeId(n) : n[field];
      if (value) put(value, { refs: [n.show.key], owners: [n.key] });
    }
  } else if (field === 'role') {
    // 普通候选词会合并标点不同的角色名。这里直接读取作品名单中的完整角色名。
    for (const work of works) {
      const row = { refs: [work.key] };
      for (const node of work.deep) {
        if (node.isNode) for (const actor of castOf(node)) put(actor.role, row);
      }
    }
  } else {
    for (const row of keywordIndex.groups.get(field) || []) {
      if (field === 'show') {
        for (const value of showAliases(nodes[row.identity])) put(value, row);
      } else if (field === 'file') put(row.identity, row);
      else if (field === 'episodeTitle') {
        put(row.text, row);
        put(imdbOf(row.node).标题, row);
      } else if (field === 'person') {
        put(row.text, row);
        // 演员候选含身份编号，编号不能作为演员姓名命中。
        for (const name of row.alias) if (name !== row.identity) put(name, row);
      }
    }
  }
  csvIndexes.set(field, index);
  return index;
}

async function csvLookup(values, field, current) {
  const index = csvIndex(field);
  const hits = new Set(), misses = [];
  let matched = 0, done = 0;
  for (const value of values) {
    const found = index.get(value);
    if (found) {
      matched++;
      for (const row of found) hits.add(row);
    } else if (misses.length < 6) misses.push(value);
    if (++done % 2000 === 0) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!current()) return null;
    }
  }
  const targets = field === 'file'
    ? { files: new Set([...hits].map(row => row.identity)), works: new Set([...hits].flatMap(row => [...row.refs])) }
    : wordTargets(hits);
  return { matched, misses, targets };
}

function openCsvSearch() {
  const previous = draft.find(t => t.key === 'csv');
  const pending = input.value.trim();
  const base = mergeTerms(draft.filter(t => t.key !== 'csv'), pending ? typedTerms(pending) : []);
  const options = Object.entries(csvFields).map(([key, name]) =>
    '<option value="' + key + '">' + name + '</option>').join('');
  openPanel('csvDialog', head('CSV 批量检索') +
    '<div class="mBody">' +
    '<p class="csvIntro">选择一列，按对应字段精确检索。每行一个值，匹配任一值即可。</p>' +
    '<input id="csvFile" type="file" accept=".csv,text/csv" aria-label="选择 CSV 文件" hidden>' +
    '<button type="button" id="csvChoose">' + ic('Table2', 24) +
    '<span><b id="csvName">点击选择或拖入 CSV 文件</b><small id="csvInfo">支持 UTF-8、GB18030，文件最大 10 MB</small></span>' +
    '<span id="csvReplace" class="soft">选择文件</span></button>' +
    '<div class="csvFileLine"><label><input type="checkbox" id="csvHeader" checked>首行是表头</label>' +
    '<button id="csvTemplate" class="textBtn" type="button">' + ic('Download',14) + '下载示例 CSV</button></div>' +
    '<div id="csvConfig" hidden><div class="csvSelectors">' +
    '<label>选择数据列<select id="csvColumn"></select></label>' + ic('ArrowRight',17) +
    '<label>检索字段<span id="csvMapping" aria-live="polite"></span>' +
    '<select id="csvField" required aria-describedby="csvSummary"><option value="" disabled>请选择对应字段</option>' + options + '</select></label></div>' +
    '<div class="csvPreviewTitle"><b>数据预览</b><span id="csvRange"></span></div>' +
    '<div id="csvPreview"></div><div id="csvSummary" role="status"></div></div>' +
    '<p id="csvError" role="alert"></p>' +
    (base.length ? '<div class="csvBase">同时满足已有条件　' + base.map(t => '<span>' + esc(describe(t)) + '</span>').join(' ') + '</div>' : '') +
    '</div><div class="mFoot"><span>' + ic('LockKeyhole',14) + '文件仅在当前浏览器读取</span>' +
    btn('close', '取消', 'soft') + '<button type="button" class="primary" id="csvApply" disabled>开始检索</button></div>');

  const picker = $('#csvFile'), choose = $('#csvChoose'), header = $('#csvHeader'),
    column = $('#csvColumn'), field = $('#csvField'), apply = $('#csvApply'), error = $('#csvError'),
    summary = $('#csvSummary'), preview = $('#csvPreview'), config = $('#csvConfig'), mapping = $('#csvMapping');
  let source, rows, width, task = 0, term;
  const label = i => '第 ' + (i + 1) + ' 列' + (header.checked && rows[0][i]?.trim() ? ' · ' + rows[0][i].trim().slice(0, 70) : '');
  const start = () => Number(header.checked);
  const cell = s => esc((s || '').slice(0, 120));
  function showTable() {
    const selected = column.value === '' ? -1 : +column.value;
    // 宽表只渲染所选列附近的几列，完整列名始终可从上方下拉框选择。
    const first = Math.max(0, Math.min(width - 4, selected - 1));
    const cols = Array.from({length: Math.min(width, 4)}, (_, i) => first + i);
    const sample = rows.slice(start(), start() + 4);
    $('#csvRange').textContent = (width > 4 ? '第 ' + (first + 1) + '–' + (first + 4) + ' 列 · ' : '') +
      (sample.length ? '前 ' + sample.length + ' 行' : '没有数据行');
    const active = i => selected === i ? ' class="active"' : '';
    preview.innerHTML = '<table aria-label="CSV 数据预览"><thead><tr>' + cols.map(i =>
      '<th' + active(i) + '><button data-col="' + i + '" aria-pressed="' + (selected === i) +
      '" title="' + esc(label(i)) + '">' + (selected === i ? ic('Check',14) : '') +
      '<span>' + (header.checked && rows[0][i]?.trim() ? cell(rows[0][i]) : '第 ' + (i+1) + ' 列') +
      '</span></button></th>').join('') + '</tr></thead><tbody>' +
      sample.map(row => '<tr>' + cols.map(i => '<td' + active(i) + ' title="' + cell(row[i]) + '">' +
        (cell(row[i]) || '—') + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  }
  async function refresh(resetField) {
    const request = ++task;
    const current = () => request === task && picker.isConnected;
    term = null;
    apply.disabled = true;
    apply.textContent = '开始检索';
    error.textContent = '';
    showTable();
    field.disabled = column.value === '';
    if (column.value === '') {
      field.value = '';
      mapping.textContent = '';
      summary.textContent = '选择上方的数据列，或直接点击预览表头。';
      return;
    }
    const index = +column.value;
    const title = header.checked ? rows[0][index] : '';
    const automatic = csvHeaders.get(title) || '';
    if (resetField) field.value = automatic;
    const key = field.value;
    if (!key) {
      mapping.textContent = '待映射';
      const reason = !header.checked ? '文件无表头' : !title?.trim() ? '此列表头为空'
        : '表头与支持的字段名不完全一致';
      summary.textContent = reason + '，请手动选择对应的检索字段。';
      return;
    }
    mapping.textContent = automatic === key ? '自动匹配' : '手动映射';
    const values = new Set();
    let empty = 0, repeated = 0;
    for (let i = start(); i < rows.length; i++) {
      const value = (rows[i][index] || '').trim();
      if (!value) { empty++; continue; }
      if (values.has(value)) repeated++;
      else values.add(value);
    }
    const stats = '有效 ' + nf(values.size) + ' 项 · 空值 ' + nf(empty) + ' 行 · 重复 ' + nf(repeated) + ' 行';
    summary.textContent = stats + (values.size ? ' · 正在核对…' : '');
    if (!values.size) {
      error.textContent = rows.length === start() ? '仅有表头。若首行是数据，请取消勾选「首行是表头」。' : '所选列没有有效值，请换一列。';
      return;
    }
    const result = await csvLookup(values, key, current);
    if (!current() || !result) return;
    const {matched, misses, targets} = result;
    summary.innerHTML = '<div><b>' + stats + '</b><span>库内匹配 ' + nf(matched) + ' 项</span></div>' +
      (misses.length ? '<details><summary>未匹配 ' + nf(values.size - matched) + ' 项</summary><p>' +
      misses.map(cell).join('、') + (values.size - matched > misses.length ? ' 等' : '') + '</p></details>' : '');
    term = { key: 'csv', text: '第' + (index + 1) + '列 · ' + csvFields[key] + ' ' + nf(values.size) + ' 项',
      source, index, field: key, header: header.checked, matched, targets };
    apply.disabled = false;
  }
  function updateColumns(selected, savedField) {
    column.innerHTML = '<option value="">请选择一列</option>' + Array.from({length:width}, (_,i) =>
      '<option value="' + i + '">' + esc(label(i)) + '</option>').join('');
    column.value = selected;
    if (savedField) field.value = savedField;
    refresh(!savedField);
  }
  async function read(file, restore) {
    const request = ++task;
    source = file;
    rows = term = null;
    config.hidden = apply.disabled = true;
    error.textContent = '';
    $('#csvName').textContent = file.name;
    $('#csvReplace').textContent = '更换文件';
    $('#csvInfo').textContent = '正在读取…';
    try {
      if (!/\.csv$/i.test(file.name)) throw new Error('请选择 .csv 文件，Excel 工作簿请先另存为 CSV。');
      const data = await csvReadFile(file);
      if (request !== task || !picker.isConnected) return;
      width = data.reduce((max, row) => Math.max(max, row.length), 0);
      if (width > 16384) throw new Error('表格列数过多，请只保留需要检索的列。');
      rows = data;
      $('#csvInfo').textContent = fsz(file.size) + ' · ' + nf(rows.length) + ' 行 · ' + nf(width) + ' 列';
      config.hidden = false;
      header.checked = restore?.header ?? header.checked;
      updateColumns(restore?.index ?? (width === 1 ? 0 : ''), restore?.field);
    } catch (e) {
      if (request !== task || !picker.isConnected) return;
      $('#csvInfo').textContent = '无法读取文件';
      error.textContent = e.message;
    }
  }
  choose.onclick = () => picker.click();
  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = '';
    if (file) read(file);
  };
  choose.ondragover = e => { e.preventDefault(); choose.classList.add('drag'); };
  choose.ondragleave = () => choose.classList.remove('drag');
  choose.ondrop = e => {
    e.preventDefault();
    choose.classList.remove('drag');
    if (e.dataTransfer.files.length === 1) read(e.dataTransfer.files[0]);
    else error.textContent = '请一次拖入一个 CSV 文件。';
  };
  header.onchange = () => { if (rows) updateColumns(column.value); };
  column.onchange = () => refresh(true);
  field.onchange = () => refresh(false);
  preview.onclick = e => {
    const b = e.target.closest('[data-col]');
    if (b && b.dataset.col !== column.value) {
      column.value = b.dataset.col;
      refresh(true);
    }
  };
  apply.onclick = () => {
    if (!term) return;
    const terms = mergeTerms(base, [term]), plan = vfPlan(terms);
    if (!plan || plan.error) {
      error.textContent = plan?.error || '请核对搜索框中的其他条件。';
      return;
    }
    closePanel();
    search(termText(terms), plan, st.sort);
  };
  $('#csvTemplate').onclick = () => {
    const a = document.createElement('a');
    const data = '\uFEFF片名,演员,原件编号\r\n狂飙,张颂文,V0005\r\n教父,马龙·白兰度,P_movie_238\r\n';
    a.href = URL.createObjectURL(new Blob([data], {type: 'text/csv;charset=utf-8'}));
    a.download = '影视资源库-批量检索示例.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  if (previous) read(previous.source, previous);
}
