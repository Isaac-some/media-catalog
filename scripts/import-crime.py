"""Merge the reviewed public TMDB snapshot. Run with Python 3, Pillow and the source directory.

Only allow-listed public metadata and WebP thumbnails leave the source tree. Never
copy CSV/JSON objects wholesale. Platform video references stay outside inventory.
"""
import argparse
import csv
import hashlib
import io
import json
import re
from collections import defaultdict
from pathlib import Path

from PIL import Image

WEB = Path(__file__).resolve().parents[1] / 'web'
LANGUAGES = {
    'zh': '汉语', 'cn': '粤语', 'en': '英语', 'es': '西班牙语', 'ko': '韩语',
    'it': '意大利语', 'ja': '日语', 'hi': '印地语', 'da': '丹麦语', 'pt': '葡萄牙语',
    'fr': '法语', 'de': '德语', 'th': '泰语', 'ru': '俄语', 'la': '拉丁语',
}
JOBS = {
    'Director': '导演', 'Writer': '编剧', 'Screenplay': '编剧', 'Teleplay': '编剧',
    'Producer': '制片人', 'Executive Producer': '执行制片人', 'Creator': '创作者',
    'Director of Photography': '摄影指导', 'Editor': '剪辑师', 'Story': '故事',
    'Original Music Composer': '原创音乐', 'Music': '音乐', 'Co-Executive Producer': '联合执行制片人',
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path, name):
    return json.loads((path / 'data' / (name + '.json')).read_text(encoding='utf-8'))


def table(path, name):
    with (path / 'data' / (name + '.csv')).open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))


def identity(row):
    kind = row['media_type']
    require(kind in ('movie', 'tv'), 'Unknown work type')
    return f"{kind}_{int(row['tmdb_id'])}"


def clean(d):
    return {k: v for k, v in d.items() if v is not None and v != '' and v != []}


def person(a, role=None):
    return clean({'姓名': a['name'], '原文姓名': a.get('original_name'), '人物编号': a['tmdb_id'],
                  '职务': role, '角色': a.get('character')})


def actors(people):
    return [clean({'id': p['tmdb_id'], 'name': p['name'], 'en': p.get('original_name'),
                   'role': p.get('character')}) for p in people]


def attributes(row, level):
    v = {'评分': row.get('vote_average'), '评分票数': row.get('vote_count')}
    if level == 2:
        v['单集类型'] = '常规集' if row['season_number'] else '特别篇'
        v['工作人员'] = [{'姓名': n, '职务': job} for col, job in [('directors', '导演'), ('writers', '编剧')]
                          for n in row.get(col, [])]
    else:
        v['工作人员'] = [person(c, job) for c in row.get('crew', [])
                        for job in dict.fromkeys(JOBS.get(a, a) for a in c.get('jobs', []))]
        if level == 1:
            v['本季演员表'] = [person(c) for c in row.get('cast', [])]
        else:
            lang = row.get('original_language')
            v.update({
                '原始语言': LANGUAGES.get(lang, lang), '出品地区': row.get('origin_country_zh'),
                '对白语言': [LANGUAGES.get(o['code'], o.get('name')) for o in row.get('spoken_languages', [])],
                '播出平台': [o['name'] for o in row.get('networks', [])],
                '制作公司': [o['name'] for o in row.get('production_companies', [])],
                '创作者': [person(o) for o in row.get('created_by', [])],
                '播出状态': row.get('status_zh'), '最近播出日期': row.get('last_air_date'),
                '总季数': row.get('number_of_seasons_tmdb'), '总集数': row.get('number_of_episodes_tmdb'),
                '热度': row.get('popularity'), '仍在制作': row.get('in_production'),
            })
    return clean(v)


def online(rows, works):
    videos = defaultdict(list)
    seen = set()
    for row in rows:
        space, key, site = identity(row), row['video_key'], row['site']
        require(space in works, 'Missing video parent')
        if site == 'YouTube' and re.fullmatch(r'[A-Za-z0-9_-]{11}', key):
            target = 'https://www.youtube.com/watch?v=' + key
        elif site == 'Vimeo' and re.fullmatch(r'[0-9]{1,15}', key):
            target = 'https://vimeo.com/' + key
        else:
            raise ValueError('Unknown player or invalid platform identifier')
        require(row['source_url'] == target, 'Video source mismatch')
        require(row['video_type'] in {'Trailer', 'Teaser', 'Featurette', 'Clip', 'Opening Credits',
                                      'Behind the Scenes', 'Bloopers'}, 'Unknown video type')
        entry = (space, site, key)
        if entry in seen:
            continue
        seen.add(entry)
        name = ' '.join((row['name'] or row['verified_title']).split())
        videos[space].append({'site': site, 'key': key, 'type': row['video_type'], 'name': name,
                              'embed': row['embed_allowed'] == 'yes'})
    require(videos.keys() == works.keys(), 'Missing platform references')
    return videos


def thumbnail(source, row):
    path = (source / row['path']).resolve()
    require(path.is_relative_to((source / 'images').resolve()), 'Artwork outside image directory')
    require(row['source_url'].startswith('https://image.tmdb.org/t/p/'), 'Unsupported artwork provider')
    data = path.read_bytes()
    require(hashlib.sha256(data).hexdigest() == row['sha256'], 'Image fingerprint mismatch')
    w, h = int(row['width']), int(row['height'])
    require(0 < w <= 300 and 0 < h <= 640, 'Only reviewed low-resolution thumbnails are permitted')
    with Image.open(io.BytesIO(data)) as image:
        require(image.format == 'JPEG' and image.size == (w, h), 'Artwork dimensions/format mismatch')
        out = io.BytesIO()
        image.convert('RGB').save(out, 'WEBP', quality=80, method=4)
    return out.getvalue()


def artwork(source, rows, nodes, collections, catalog, images, existing):
    pending = {}
    uses = {(x['key'], x['kind'], x['id']): x for x in catalog['files']}
    dimensions = {}
    # Process actual artwork first; borrowed season and collection covers are display-only.
    for r in sorted(rows, key=lambda r: bool(r['fallback_from'])):
        data = thumbnail(source, r)
        category, *numbers = r['key'].split(':')
        key = '_'.join(['tv' if category == 'season' else category, *numbers])
        owner = collections[int(numbers[0])] if category == 'collection' else nodes[key]
        field = 'poster' if 'poster' in r['kind'] else 'back'
        if key in existing and owner.get(field) and not owner[field].startswith('TM'):
            # The existing sample already has parent-specific artwork and stock counts.
            continue
        if r['fallback_from']:
            src_kind, src_id, role = r['fallback_from'].split(':')
            require(role == ('poster' if field == 'poster' else 'backdrop'), 'Wrong image fallback')
            owner[field] = nodes[f'{src_kind}_{src_id}'][field]
            owner[field + 'Fallback'] = True
            continue
        require(r['kind'] in ('posters', 'backdrops'), 'Unknown artwork type')
        # The same TMDB image may be present in different thumbnail size buckets.
        image_id = 'TM' + hashlib.sha256(r['tmdb_path'].encode()).hexdigest()[:16].upper()
        owner[field] = image_id
        # Every usage describes the one published rendition, even if the source
        # also supplied a smaller rendition of the same artwork for a season.
        w, h = dimensions.setdefault(image_id, (int(r['width']), int(r['height'])))
        if image_id not in images:
            target = './assets/images/' + hashlib.sha256(data).hexdigest()[:16] + '.webp'
            pending[target] = data
            images[image_id] = target
        if category == 'collection':
            continue
        kind = '海报' if field == 'poster' else '背景图'
        use = (key, kind, image_id)
        if use not in uses:
            uses[use] = {'id': image_id, 'key': key, 'kind': kind, 'fmt': 'jpg', 'w': w, 'h': h,
                         'thumbnailOnly': True, 'source': 'TMDB 低清缩略图'}
            catalog['files'].append(uses[use])
        uses[use].update(w=w, h=h)
    return pending


def main(source):
    catalog, levels, media, totals = [read(WEB, k) for k in ('catalog', 'levels', 'media', 'totals')]
    require(not catalog.get('localCatalog'), 'Refusing to merge a private catalog')
    nodes = {n['key']: n for n in catalog['nodes']}
    existing = set(nodes)
    works = {identity(w): w for w in table(source, 'all_titles')}
    roots = read(source, 'tv_shows') + read(source, 'movies')
    require(len(works) == len(roots) == 100 and works.keys() == {identity(w) for w in roots},
            'Title manifest does not match source works')
    collections = {c['tmdb_id']: {'id': c['tmdb_id'], 'name': c['name']} for c in read(source, 'collections')}
    videos = online(table(source, 'video_catalog'), works)
    seasons, episodes = read(source, 'seasons'), read(source, 'episodes')

    def add(row, key, level, values):
        if key not in nodes:
            imdb = row.get('imdb_id') or (row.get('external_ids') or {}).get('imdb_id')
            values.update(key=key, tmdb=row['tmdb_id'], imdb=imdb)
            nodes[key] = clean(values)
            catalog['nodes'].append(nodes[key])
            levels[key] = {'TMDB资料': attributes(row, level)}
        return nodes[key]

    for row in roots:
        key = identity(row)
        title = works[key]
        obj = add(row, key, 0, {
            'name': title['title'], 'alt': title['original_title'], 'num': row['tmdb_id'],
            'date': row.get('first_air_date') or row.get('release_date'), 'min': row.get('runtime_minutes'),
            'actors': actors(row.get('cast', [])), 'genres': [g['name'] for g in row.get('genres', [])],
        })
        obj.update(mediaType=row['media_type'], batch='crime', onlineVideos=videos[key])
        aliases = [x for x in (title['title'], title['original_title'], row.get('seed_title'))
                   if x and x not in (obj['name'], obj.get('alt'))]
        if aliases:
            obj['aliases'] = list(dict.fromkeys(aliases))
        if row.get('belongs_to_collection'):
            obj['collection'] = collections[row['belongs_to_collection']['tmdb_id']]

    for row in sorted(seasons, key=lambda x: (x['tv_id'], x['season_number'] == 0, x['season_number'])):
        show = f"tv_{row['tv_id']}"
        num = row['season_number']
        require(show in works, 'Unknown season owner')
        add(row, f'{show}_{num}', 1, {'num': num, 'name': row['name'], 'date': row.get('air_date')})
        totals.setdefault(show, {})[str(num)] = row['episode_count_tmdb']

    for row in sorted(episodes, key=lambda x: (x['tv_id'], x['season_number'], x['episode_number'])):
        season = f"tv_{row['tv_id']}_{row['season_number']}"
        num = row['episode_number']
        require(season in nodes, 'Unknown episode owner')
        add(row, f'{season}_{num}', 2, {'num': num, 'name': row['name'], 'date': row.get('air_date'),
                                      'min': row.get('runtime_minutes'), 'guests': actors(row.get('guest_stars', []))})

    images = table(source, 'image_catalog')
    pending = artwork(source, images, nodes, collections, catalog, media['images'], existing)
    require(all(nodes[k].get('poster') for k in works), 'All works must have artwork')
    require(len({nodes[k]['collection']['id'] for k in works if 'collection' in nodes[k]}) == len(collections),
            'Unlinked movie collection')
    payload = {}
    for name, data in {'catalog': catalog, 'levels': levels, 'media': media, 'totals': totals}.items():
        fmt = {'indent': 2} if name == 'totals' else {'separators': (',', ':')}
        text = json.dumps(data, ensure_ascii=False, allow_nan=False, **fmt)
        require(not re.search(r'(?:file|https?|tos)://|/Users/|/private/|飞书|原清单行|试入图片|样表图片|api_key|access_token', text, re.I),
                f'Non-public field in {name}')
        payload[WEB / 'data' / (name + '.json')] = text
    for name, data in pending.items():
        (WEB / name).write_bytes(data)
    for path, text in payload.items():
        path.write_text(text, encoding='utf-8')
    print(f'{len(works)} works, {len(seasons)} seasons, {len(episodes)} episodes, {len(collections)} collections')
    print(f'{len(images)} images checked, {len(pending)} added; {sum(map(len, videos.values()))} external references')
    print(f'{len(nodes)} merged nodes, {len(catalog["files"])} image usages')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    main(parser.parse_args().source.resolve())
