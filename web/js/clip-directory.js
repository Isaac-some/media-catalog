'use strict';

// The manifest may contain commas, quotes and line breaks in unrelated columns.
function clipRows(text) {
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  const invalid = () => { throw new Error('片段清单的 CSV 引号格式有误，请检查后重新选择。'); };
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === undefined) invalid();
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === ',' || ch === '\n' || ch === '\r' || ch === undefined) {
      row.push(field);
      field = '';
      closed = false;
      if (ch === ',') continue;
      if (row.length > 1 || row[0].trim()) rows.push(row);
      row = [];
      if (ch === '\r' && text[i + 1] === '\n') i++;
    } else if (closed) invalid();
    else if (ch === '"') {
      if (field) invalid();
      quoted = true;
    } else field += ch;
  }
  const header = (rows.shift() || []).map(h => h.trim());
  const columns = ['media_type', 'tmdb_id', 'clip_file'].map(name => header.indexOf(name));
  if (columns.some(i => i < 0 || header.lastIndexOf(header[i]) !== i))
    throw new Error('片段清单需要各一列 media_type、tmdb_id 和 clip_file，请检查表头。');
  return rows.map(r => r.length === header.length ? columns.map(i => r[i]) : []);
}

// FileList is the fallback for browsers without a directory handle. Keep only
// file references, not their contents. webkitRelativePath includes the picked folder.
function clipFileList(files) {
  const folders = new Set(), indexed = new Map();
  let rootName;
  for (const file of files) {
    const [root, ...parts] = file.webkitRelativePath.split('/');
    if (!root || !parts.length || parts.some(p => !p || p === '.' || p === '..')) continue;
    rootName ??= root;
    if (root !== rootName) throw new Error('请一次只选择一个片段目录。');
    if (!['data', 'videos', 'clips', 'tv', 'movie'].includes(parts[0])) continue;
    folders.add(parts[0]);
    const path = parts.join('/');
    if (path !== 'data/short_clips.csv' && !/^(?:videos\/clips\/|clips\/)?(?:tv|movie)\/[^/]+\.mp4$/i.test(path)) continue;
    for (let i = 2; i < parts.length; i++) folders.add(parts.slice(0, i).join('/'));
    indexed.set(path, indexed.has(path) ? null : { getFile: async () => file });
  }
  function folder(prefix) {
    return {
      async getDirectoryHandle(name) {
        const path = prefix + name;
        return folders.has(path) ? folder(path + '/') : null;
      },
      async getFileHandle(name) { return indexed.get(prefix + name); },
      async *entries() {
        for (const [path, ref] of indexed) {
          if (path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
            yield [path.slice(prefix.length), ref];
        }
      },
    };
  }
  return folder('');
}
async function clipChild(parent, name, file = false) {
  if (!parent) return null;
  try {
    return await (file ? parent.getFileHandle(name) : parent.getDirectoryHandle(name));
  } catch (e) {
    if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return null;
    throw e;
  }
}

async function matchClipDirectory(directory, catalog) {
  const root = directory.getDirectoryHandle ? directory : clipFileList(directory);
  const data = await clipChild(root, 'data');
  const videos = await clipChild(root, 'videos');
  const hasManifest = !!(data || videos);
  // A selected package root must pass its own manifest. Never silently fall
  // back to a filename match when its manifest is missing or inconsistent.
  let rows;
  if (hasManifest) {
    const manifest = await clipChild(data, 'short_clips.csv', true);
    if (!manifest) throw new Error('没有找到 data/short_clips.csv，请选择完整资料目录或其中的 clips 文件夹。');
    const file = await manifest.getFile();
    if (file.size > 2 * 1024 * 1024) throw new Error('片段清单超过 2 MB，请核对所选目录。');
    rows = clipRows(await file.text());
  }
  const clips = hasManifest ? await clipChild(videos, 'clips') : await clipChild(root, 'clips') || root;
  const allowed = new Set(catalog.filter(w => w.key === (w.mediaType || 'tv') + '_' + w.tmdb).map(w => w.key));
  const entries = new Map(), seen = new Set();
  let total = 0;
  function add(key, ref) {
    if (!allowed.has(key)) return;
    if (seen.has(key)) entries.delete(key);
    else if (ref && ref.kind !== 'directory') entries.set(key, { getFile: () => ref.getFile() });
    seen.add(key);
  }
  const folders = { tv: await clipChild(clips, 'tv'), movie: await clipChild(clips, 'movie') };
  if (hasManifest) {
    total = rows.length;
    for (const [type, id, path] of rows) {
      if (!['tv', 'movie'].includes(type) || !/^[1-9]\d*$/.test(id)) continue;
      const key = type + '_' + id;
      const filename = id + '.mp4';
      // Construct the only permitted relative path. No path from the CSV
      // is passed to the file system, even if a row contains a matching ID.
      const valid = path === 'videos/clips/' + type + '/' + filename && allowed.has(key);
      add(key, valid ? await clipChild(folders[type], filename, true) : null);
    }
  } else {
    for (const [type, folder] of Object.entries(folders)) {
      if (!folder) continue;
      for await (const [name, ref] of folder.entries()) {
        if (!/\.mp4$/i.test(name)) continue;
        total++;
        const match = /^([1-9]\d*)\.mp4$/.exec(name);
        if (match) add(type + '_' + match[1], ref);
      }
    }
  }
  if (!entries.size) throw new Error(hasManifest
    ? '清单中没有匹配的片段，请核对作品类型、TMDB 编号和文件位置。'
    : '没有匹配的片段，请选择包含 tv 或 movie 子目录的 clips 文件夹，或完整资料目录。');
  return { entries, skipped: total - entries.size };
}
