import json, re, unicodedata, datetime

GHARBIA_AREAS = {
    'طنطا': 'طنطا', 'المحلة الكبرى': 'المحلة الكبرى', 'كفر الزيات': 'كفر الزيات', 'مركز كفر الزيات': 'كفر الزيات',
    'قطور': 'قطور', 'سمنود': 'سمنود', 'السنطة': 'السنطة', 'أبو صير بنا': 'أبو صير بنا', 'سنباط': 'سنباط',
    'بسيون': 'بسيون', 'زفتى': 'زفتى', 'زفتا': 'زفتى', 'بركة السبع': 'بركة السبع', 'محلة روح': 'محلة روح',
    'الجابرية': 'الجابرية', 'شبشير': 'شبشير', 'صفط تراب': 'صفط تراب',
}
OUT_OF_SCOPE = {'المنصورة', 'ميت غمر', 'السنبلاوين', 'طلخا', 'دكرنس', 'أجا', 'منية النصر'}

DAY_AR = {'Saturday': 'السبت', 'Sunday': 'الأحد', 'Monday': 'الاثنين', 'Tuesday': 'الثلاثاء',
          'Wednesday': 'الأربعاء', 'Thursday': 'الخميس', 'Friday': 'الجمعة'}
DAY_ORDER = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة']

HONORIFICS = ('دكتور', 'دكتورة', 'د.', 'د ', 'dr.', 'dr', 'الدكتور', 'الدكتورة')
CENTRE_MARKERS = ('مركز', 'عيادة', 'عيادات', 'كلينيك', 'سنتر', 'مستشفى', 'dental', 'clinic', 'center', 'centre')


def norm_ar(s):
    if not s:
        return ''
    s = unicodedata.normalize('NFKC', s)
    s = re.sub(r'[\u064B-\u0652\u0670\u0640]', '', s)  # diacritics + tatweel
    s = s.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي').replace('ة', 'ه')
    s = re.sub(r'[^\w\s]', ' ', s)
    return re.sub(r'\s+', ' ', s).strip().lower()


def strip_honorific(name):
    n = name.strip()
    low = n.lower()
    for h in HONORIFICS:
        if low.startswith(h + ' '):
            n = n[len(h):].strip()
            break
    return n


def kind_of(name):
    low = name.lower()
    for m in CENTRE_MARKERS:
        if low.startswith(m) or (' ' + m + ' ') in low:
            return 'centre'
    return 'dentist'


def slugify(name, source_key, area=''):
    base = unicodedata.normalize('NFKC', name)
    base = re.sub(r'[\u064B-\u0652\u0670\u0640]', '', base)
    base = re.sub(r'[^\w\s-]', '', base, flags=re.UNICODE)
    base = re.sub(r'\s+', '-', base.strip())
    area_part = ''
    if area:
        a = re.sub(r'[^\w\s-]', '', unicodedata.normalize('NFKC', area), flags=re.UNICODE)
        area_part = '-' + re.sub(r'\s+', '-', a.strip())
    return (base[:48] + area_part + '-' + source_key)


def hours_of(raw):
    """Return dict day->'HH:MM-HH:MM' in Arabic day keys, or {} if unknown."""
    out = {}
    if not raw:
        return out
    for block in raw:
        opens, closes = block.get('opens'), block.get('closes')
        if not opens or not closes:
            continue
        if opens == '00:00' and closes in ('23:59', '00:00'):
            return {}
        for d in block.get('dayOfWeek', []):
            ar = DAY_AR.get(d)
            if ar:
                out[ar] = f'{opens}-{closes}'
    return out


def main():
    dentists = [json.loads(l) for l in open('/tmp/dk/dentists.jsonl', encoding='utf-8')]
    enwany = json.load(open('/tmp/dk/enwany_items.json', encoding='utf-8'))

    records = []
    seen_norm = {}

    for d in dentists:
        area = GHARBIA_AREAS.get(d.get('area') or '')
        if not area:
            continue
        name = (d.get('name') or '').strip()
        if not name:
            continue
        rec = {
            'name': strip_honorific(name),
            'kind': kind_of(name),
            'area': area,
            'address': (d.get('address') or '').strip() or None,
            'phones': [],
            'hours': hours_of(d.get('hours')),
            'lat': d.get('lat'), 'lon': d.get('lon'),
            'map_url': d.get('map_url'),
            'source_name': 'دكاترة مصر (dakatramisr.com)',
            'source_url': d.get('source_url'),
            'retrieved_at': d.get('retrieved_at'),
        }
        key = norm_ar(rec['name']) + '|' + area
        if key in seen_norm:
            continue
        seen_norm[key] = rec
        records.append(rec)

    # enrich with phones from 3enwany
    matched = 0
    unmatched = []
    for e in enwany:
        area_raw = e.get('area_raw') or ''
        area = None
        for k, v in GHARBIA_AREAS.items():
            if k in area_raw:
                area = v
                break
        name = strip_honorific(e['name'])
        n = norm_ar(name)
        hit = None
        for key, rec in seen_norm.items():
            rn = norm_ar(rec['name'])
            if not area or rec['area'] != area:
                continue
            if rn == n or (len(n) > 9 and (n in rn or rn in n)):
                hit = rec
                break
        if hit:
            if e.get('phone') and e['phone'] not in [p['number'] for p in hit['phones']]:
                hit['phones'].append({'number': e['phone'], 'type': 'clinic', 'source': 'عنواني (3enwany.com)'})
            matched += 1
        else:
            unmatched.append({'name': name, 'area': area, 'phone': e.get('phone'), 'source_url': e.get('source_url')})

    for u in unmatched:
        if not u['area']:
            continue
        rec = {
            'name': u['name'], 'kind': kind_of(u['name']), 'area': u['area'],
            'address': None, 'phones': [{'number': u['phone'], 'type': 'clinic', 'source': 'عنواني (3enwany.com)'}] if u['phone'] else [],
            'hours': {}, 'lat': None, 'lon': None, 'map_url': None,
            'source_name': 'عنواني (3enwany.com)', 'source_url': u['source_url'],
            'retrieved_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
        key = norm_ar(rec['name']) + '|' + rec['area']
        if key in seen_norm:
            continue
        seen_norm[key] = rec
        records.append(rec)

    # slugs
    used = set()
    for i, r in enumerate(records):
        s = slugify(r['name'], f'{i}', r.get('area'))
        while s in used:
            s = s + 'x'
        used.add(s)
        r['slug'] = s

    stats = {
        'total': len(records),
        'dentists': sum(1 for r in records if r['kind'] == 'dentist'),
        'centres': sum(1 for r in records if r['kind'] == 'centre'),
        'with_phone': sum(1 for r in records if r['phones']),
        'with_address': sum(1 for r in records if r['address']),
        'with_hours': sum(1 for r in records if r['hours']),
        'with_geo': sum(1 for r in records if r['lat']),
        'enwany_matched': matched,
        'enwany_new': len(unmatched),
    }
    print(json.dumps(stats, ensure_ascii=False, indent=1))
    areas = {}
    for r in records:
        areas[r['area']] = areas.get(r['area'], 0) + 1
    print(sorted(areas.items(), key=lambda x: -x[1]))
    json.dump(records, open('/tmp/dk/records.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
