'use strict';

const csvByteLimit = 10 * 1024 * 1024;
const csvTooLarge = '文件超过 10 MB，请拆分后再导入。';
const csvNotText = '无法识别为文本表格。请在 Excel 中另存为 CSV UTF-8 文件后再导入。';

async function csvReadFile(file) {
  if (!file || typeof file.arrayBuffer !== 'function') throw Error('请先选择一个 CSV 文件。');
  if (file.size > csvByteLimit) throw Error(csvTooLarge);
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    throw Error('无法读取所选文件，请检查文件是否可用，再重新选择。');
  }
  if (bytes.byteLength > csvByteLimit) throw Error(csvTooLarge);
  // 有 BOM 时遵循文件声明。无 BOM 时只在 UTF-8 解码失败后尝试中文 Excel 编码。
  const [a,b,c] = bytes;
  const bom = a === 255 && b === 254 ? 'utf-16le' : a === 254 && b === 255 ? 'utf-16be'
    : a === 239 && b === 187 && c === 191 ? 'utf-8' : '';
  const decode = encoding => new TextDecoder(encoding, {fatal:true}).decode(bytes);
  let text;
  try {
    text = decode(bom || 'utf-8');
  } catch {
    if (bom) throw Error(csvNotText);
    try { text = decode('gb18030'); } catch { throw Error(csvNotText); }
  }
  return csvParse(text);
}

// 取前 16 条含分隔符的记录，比对列数是否稳定，忽略引号内的符号和换行。
function csvSeparator(text) {
  const separators = ['\t', ',', ';'];
  const samples = [];
  let quoted = false, counts = [0,0,0];
  for (let i=0; i<=text.length && samples.length<16; i++) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === '\r' || c === '\n' || i === text.length) {
      if (counts.some(Boolean)) {
        samples.push(counts);
        counts = [0,0,0];
      }
    } else {
      const j = separators.indexOf(c);
      if (j >= 0) counts[j]++;
    }
  }
  if (!samples.length) return ',';
  const choices = separators.map((char,j) => {
    const widths = samples.map(row => row[j]).filter(Boolean);
    const width = widths[0] || 0;
    return {char, lines:widths.length, stable:widths.filter(n => n === width).length, width};
  });
  return choices.sort((a,b) => b.lines-a.lines || b.stable-a.stable || b.width-a.width)[0].char;
}

function csvParse(text) {
  if (typeof text !== 'string') throw Error(csvNotText);
  if (text.length > csvByteLimit) throw Error(csvTooLarge);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (!text.length) throw Error('文件是空的，请选择有内容的 CSV 文件。');
  if (/^%PDF-|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) throw Error(csvNotText);
  const sep = csvSeparator(text), rows = [];
  let i = 0, cells = 0;
  while (i < text.length) {
    if (rows.length >= 100001) throw Error('文件超过 100001 行（含表头），请拆分后再导入。');
    const row = [];
    const invalid = () => Error('第 ' + (rows.length+1) + ' 行第 ' + (row.length+1) + ' 列的双引号格式不正确，请检查后重试。');
    for (;;) {
      if (++cells > 2000000) throw Error('文件超过 200 万个单元格，请减少列数或拆分文件。');
      if (text[i] === '"') {
        const start = ++i;
        for (;;) {
          i = text.indexOf('"', i);
          if (i < 0) throw invalid();
          if (text[i+1] !== '"') break;
          i += 2;
        }
        const end = i++;
        if (i < text.length && text[i] !== sep && text[i] !== '\r' && text[i] !== '\n') throw invalid();
        row.push(text.slice(start, end).replace(/""/g, '"'));
      } else {
        const start = i;
        while (i < text.length && text[i] !== sep && text[i] !== '\r' && text[i] !== '\n') {
          if (text[i] === '"') throw invalid();
          i++;
        }
        row.push(text.slice(start, i));
      }
      if (text[i] !== sep) break;
      i++;
    }
    rows.push(row);
    if (text[i] === '\r') i++;
    if (text[i] === '\n') i++;
  }
  return rows;
}
