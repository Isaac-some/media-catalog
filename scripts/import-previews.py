"""Import only the publicly addressable player ID per work, never the media package."""
import csv
import json
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1] / 'web/data'
catalog = json.loads((root / 'catalog.json').read_text(encoding='utf-8'))
targets = {n['key'] for n in catalog['nodes'] if n.get('batch') == 'crime'}
path = root / 'clips.json'
clips = [v for v in json.loads(path.read_text(encoding='utf-8')) if v['kind'] != '预览片段']
mapping = {}
with Path(sys.argv[1]).open(encoding='utf-8-sig', newline='') as source:
    for row in csv.DictReader(source):
        key = row['media_type'] + '_' + row['tmdb_id']
        video = row['source_video_id']
        if key not in targets or key in mapping or not re.fullmatch(r'(movie|tv)_[1-9]\d*', key):
            raise ValueError('Missing, duplicate or unexpected work')
        if row['source_site'] != 'bilibili' or not re.fullmatch(r'BV[0-9A-Za-z]{10}', video):
            raise ValueError('Expected a public Bilibili video ID')
        if row['source_url'].rstrip('/') != 'https://www.bilibili.com/video/' + video:
            raise ValueError('Mismatched video source')
        mapping[key] = video
if mapping.keys() != targets or len(set(mapping.values())) != 100:
    raise ValueError('Every demo title must have its own preview')
for key in sorted(mapping):
    # This is a simulated file. Its format is independent of the provider's video stream.
    clips.append(dict(id='P_' + key, key=key, kind='预览片段', fmt='mp4', demo=True,
                      source='哔哩哔哩', sampleSpec=True, bvid=mapping[key]))
path.write_text(json.dumps(clips, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('Imported', len(mapping), 'work previews')
