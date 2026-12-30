import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../web/js/clip-directory.js', import.meta.url), 'utf8');
const match = runInNewContext(source + '\nmatchClipDirectory');
const catalog = [
  { key: 'tv_7', tmdb: 7 },
  { key: 'movie_7', tmdb: 7, mediaType: 'movie' },
  { key: 'tv_34', tmdb: 34, mediaType: 'tv' },
];
const csv = (rows) => ({
  webkitRelativePath: 'sample/data/short_clips.csv',
  text: async () => '\uFEFFextra,clip_file,tmdb_id,media_type\r\n' + rows.join('\r\n'),
});
const mp4 = path => ({ webkitRelativePath: 'sample/' + path });

test('FileList 区分同编号的电影和剧，兼容带引号、换行、逗号的清单', async () => {
  const tv = mp4('videos/clips/tv/7.mp4');
  const movie = mp4('videos/clips/movie/7.mp4');
  const manifest = csv([
    '"a,b\r\n""c""",videos/clips/tv/7.mp4,"7",tv',
    ',videos/clips/movie/7.mp4,7,movie',
  ]);
  const { entries, skipped } = await match([manifest, tv, movie, mp4('videos/clips/tv/34.mp4')], catalog);
  assert.equal(entries.size, 2);
  assert.equal(skipped, 0);
  assert.equal(await entries.get('tv_7').getFile(), tv);
  assert.equal(await entries.get('movie_7').getFile(), movie);
});

test('缺清单或清单损坏时不按文件名猜测', async () => {
  const tv = mp4('videos/clips/tv/7.mp4');
  await assert.rejects(match([tv], catalog), /short_clips/);
  await assert.rejects(match([tv, csv(['"bad'])], catalog), /引号/);
  await assert.rejects(match([tv, { ...csv([]), text: async () => 'x,y,z' }], catalog), /表头/);
  await assert.rejects(match([tv, csv([',videos/clips/tv/7.mp4,7,movie'])], catalog), /没有匹配/);
});

test('冲突、越界路径、缺失文件和陌生作品均跳过', async () => {
  const manifest = csv([
    ',videos/clips/movie/7.mp4,7,movie',
    ',videos/clips/tv/7.mp4,7,tv',
    ',videos/clips/tv/7.mp4,7,tv',
    ',videos/clips/movie/../tv/34.mp4,34,tv',
    ',videos/clips/tv/45.mp4,45,tv',
    ',videos/clips/movie/8.mp4,8,movie',
  ]);
  const files = ['movie/7', 'tv/7', 'tv/34', 'tv/45'].map(name => mp4('videos/clips/' + name + '.mp4'));
  const { entries, skipped } = await match([manifest, ...files], [...catalog,
    { key: 'movie_8', tmdb: 8, mediaType: 'movie' }]);
  assert.deepEqual([...entries.keys()], ['movie_7']);
  assert.equal(skipped, 5);
});

test('直接选择 clips 或 videos，忽略无关目录', async () => {
  for (const prefix of ['', 'clips/']) {
    const files = [mp4(prefix + 'movie/7.mp4'), mp4(prefix + 'tv/7.mp4'), mp4('other/tv/34.mp4')];
    const { entries, skipped } = await match(files, catalog);
    assert.deepEqual([...entries.keys()].sort(), ['movie_7', 'tv_7']);
    assert.equal(skipped, 0);
  }
});

test('目录句柄仅读清单，只有点选后才读取对应视频', async () => {
  const reads = [];
  function folder(items) {
    const get = async name => {
      if (!items[name]) throw new DOMException('missing', 'NotFoundError');
      return items[name];
    };
    return { kind: 'directory', getDirectoryHandle: get, getFileHandle: get,
      async *entries() { yield* Object.entries(items); } };
  }
  function file(name, data) {
    return { kind: 'file', getFile: async () => { reads.push(name); return data; } };
  }
  const clips = folder({
    tv: folder({ '7.mp4': file('tv_7', 'tv') }),
    movie: folder({ '7.mp4': file('movie_7', 'movie') }),
  });
  const videos = folder({ clips });
  const data = folder({ 'short_clips.csv': file('csv', csv([
    ',videos/clips/tv/7.mp4,7,tv', ',videos/clips/movie/7.mp4,7,movie',
  ])) });
  for (const dir of [folder({ data, videos }), videos, clips]) {
    const { entries } = await match(dir, catalog);
    assert.equal(entries.size, 2);
    assert.deepEqual(reads, ['csv']);
  }
  const { entries } = await match(clips, catalog);
  assert.equal(await entries.get('movie_7').getFile(), 'movie');
  assert.deepEqual(reads, ['csv', 'movie_7']);
});
