import json, re, os, datetime

OUT = '/tmp/build/asnan'
records = json.load(open('/tmp/dk/records.json', encoding='utf-8'))

# مراكز وعيادات مسحوبة يدويًا من صفحاتها، كل واحدة بمصدرها
CENTRES = [
    dict(name='مركز المدينة لطب الأسنان', area='المحلة الكبرى', address='المحلة الكبرى - الغربية، خلف مجلس المدينة',
         phones=['0402249577', '01006132412', '01000469940'], source_name='أدريا (addarea.com)',
         source_url='https://addarea.com/addarea/page/100089/%D9%85%D8%B1%D9%83%D8%B2-%D8%A7%D9%84%D9%85%D8%AF%D9%8A%D9%86%D8%A9-%D9%84%D8%B7%D8%A8-%D8%A7%D9%84%D8%A7%D8%B3%D9%86%D8%A7%D9%86/'),
    dict(name='مركز الشافعي للأسنان', area='المحلة الكبرى', address='19 ش الجلاء، المحلة الكبرى - الغربية',
         phones=['0402243525', '01222353606'], source_name='أدريا (addarea.com)',
         source_url='https://www.addarea.com/addarea/page/109550/%D9%85%D8%B1%D9%83%D8%B2-%D8%A7%D9%84%D8%B4%D8%A7%D9%81%D8%B9%D9%89-%D9%84%D9%84%D8%A7%D8%B3%D9%86%D8%A7%D9%86/'),
    dict(name='مركز أشعة الأسنان', area='طنطا', address='211 ش الجيش، طنطا - الغربية، أمام معرض البزار للسيارات',
         phones=['0403295367'], source_name='أدريا (addarea.com)',
         source_url='https://www.addarea.com/addarea/page/137498/%D9%85%D8%B1%D9%83%D8%B2-%D8%A7%D8%B4%D8%B9%D8%A9-%D8%A7%D9%84%D8%A7%D8%B3%D9%86%D8%A7%D9%86/'),
    dict(name='مركز إكسترا دنت', area='طنطا', address='طريق الاستاد الرياضي، طنطا - الغربية',
         phones=['01158007474'], source_name='ميديكال سويفت (medical-swift.com)',
         source_url='https://medical-swift.com/ad/%d9%85%d8%b1%d9%83%d8%b2-%d8%a7%d9%83%d8%b3%d8%aa%d8%b1%d8%a7-%d8%af%d9%86%d8%aa-2/'),
    dict(name='مركز زيدان لتقويم وتجميل الأسنان', area='السنطة', address='5 شارع مستشفى راضي، السنطة - الغربية',
         phones=['01115471086'], source_name='ميديكال سويفت (medical-swift.com)',
         source_url='https://medical-swift.com/ad/%d9%85%d8%b1%d9%83%d8%b2-%d8%b2%d9%8a%d8%af%d8%a7%d9%86-%d9%84%d8%aa%d9%82%d9%88%d9%8a%d9%85-%d9%88%d8%aa%d8%ac%d9%85%d9%8a%d9%84-%d8%a7%d9%84%d8%a7%d8%b3%d9%86%d8%a7%d9%86/'),
    dict(name='Zahran Dental Clinic', area='كفر الزيات', address='شارع سعد زغلول، كفر الزيات - الغربية',
         phones=['01010310430'], source_name='ميديكال سويفت (medical-swift.com)',
         source_url='https://medical-swift.com/ad/zahran-dental-clinic-3/'),
    dict(name='مركز النخبة للأسنان (د. محمد قريبة)', area='طنطا',
         address='طنطا - طه الحكيم مع عثمان محمد، آخر شارع المحكمة، برج حمزة، أمام مبنى الحميات الجديد',
         phones=['01552370372', '0403330673'], source_name='دليلي ميديكال (dalilimedical.com)',
         source_url='https://www.dalilimedical.com/doctor-19262/%D9%85%D8%B1%D9%83%D8%B2-%D8%A7%D9%84%D9%86%D8%AE%D8%A8%D8%A9-%D9%84%D8%B7%D8%A8-%D8%A7%D9%84%D8%A7%D8%B3%D9%86%D8%A7%D9%86'),
    dict(name='مركز ضحكة لعلاج وتجميل الأسنان', area='طنطا', address='طنطا - ش سعيد، أعلى سحارة ماركت، الدور الأول',
         phones=['01061818918', '0403323535'], source_name='دليلي ميديكال (dalilimedical.com)',
         source_url='https://www.dalilimedical.com/doctor-7790/%D9%85%D8%B1%D9%83%D8%B2-%D8%B6%D8%AD%D9%83%D9%87-%D9%84%D8%B9%D9%84%D8%A7%D8%AC-%D9%88%D8%AA%D8%AC%D9%85%D9%8A%D9%84-%D8%A7%D9%84%D8%A7%D8%B3%D9%86%D8%A7%D9%86'),
    dict(name='دنتيل سنتر للأسنان', area='طنطا', address=None,
         phones=['01223178565', '0403414788'], source_name='دليلي ميديكال (dalilimedical.com)',
         source_url='https://www.dalilimedical.com/doctor-7827/%D8%AF%D9%86%D8%AA%D9%8A%D9%84-%D8%B3%D9%86%D8%AA%D8%B1-%D9%84%D9%84%D8%A7%D8%B3%D9%86%D8%A7%D9%86'),
    dict(name='مركز الخبير لطب الأسنان', area='المحلة الكبرى', address='المحلة الكبرى - ش البحر، أعلى سنتر صبري جروب',
         phones=['01025660527'], source_name='دليلي ميديكال (dalilimedical.com)',
         source_url='https://www.dalilimedical.com/doctor-14749/%D9%85%D8%B1%D9%83%D8%B2-%D8%A7%D9%84%D8%AE%D8%A8%D9%8A%D8%B1-%D9%84%D8%B7%D8%A8-%D8%A7%D9%84%D8%A7%D8%B3%D9%86%D8%A7%D9%86'),
    dict(name='مركز وايتي لتقويم وزراعة الأسنان (د. عبد الفتاح فتحي)', area='المحلة الكبرى', address=None,
         phones=['0402220322', '01069363951', '01154485681'], source_name='مادنتي (madentee.com)',
         source_url='https://madentee.com/whity/'),
    dict(name='عيادة د. معاذ السيد لتجميل وزراعة الأسنان', area='المحلة الكبرى',
         address='المحلة الكبرى - شكري القوتلي، بجوار بنك QNB، أعلى شركة WE للاتصالات',
         phones=['0402248687', '01120155252'], source_name='مادنتي (madentee.com)',
         source_url='https://madentee.com/drmoaaz-sayed/'),
    dict(name='مركز دنتولوجي للأسنان', area='كفر الزيات', address=None,
         phones=['01010104018'], source_name='إيمدنت (imdent.com)',
         source_url='https://imdent.com/clinics/mrkz-dntwlwj-llsnn-x7vcnsa9'),
    dict(name='مركز الماسة لتقويم وزراعة الأسنان', area='طنطا', address=None,
         phones=['01010635279'], source_name='دليلي ميديكال (dalilimedical.com)',
         source_url='https://www.dalilimedical.com/doctor-14586/%D9%85%D8%B1%D9%83%D8%B2-%D8%A7%D9%84%D9%85%D8%A7%D8%B3%D8%A9-%D9%84%D8%AA%D9%82%D9%88%D9%8A%D9%85-%D9%88%D8%B2%D8%B1%D8%A7%D8%B9%D8%A9-%D8%A7%D9%84%D8%A7%D8%B3%D9%86%D8%A7%D9%86'),
    dict(name='عيادات أسناني', area='المحلة الكبرى',
         address='المحلة الكبرى - شكري القوتلي، ش الصياد، خلف مدرسة التجارة، بجوار محلات سبلاش، أعلى شركة طيبة للتييفات',
         phones=['01275819191'], source_name='دليلي ميديكال (dalilimedical.com)',
         source_url='https://www.dalilimedical.com/doctor-14589/%D8%B9%D9%8A%D8%A7%D8%AF%D8%A7%D8%AA-%D8%A7%D8%B3%D9%86%D8%A7%D9%86%D9%89'),
]

NOW = datetime.datetime.now(datetime.timezone.utc).isoformat()

def slugify(name, i):
    base = re.sub(r'[^\w\s-]', '', name).strip().lower()
    base = re.sub(r'\s+', '-', base)
    ascii_part = re.sub(r'[^a-z0-9-]', '', base)
    return (ascii_part or 'record') + f'-{i}'

rows = []
used = set()
for i, r in enumerate(records):
    s = r['slug']
    while s in used:
        s += 'x'
    used.add(s)
    rows.append({
        'slug': s, 'kind': r['kind'], 'name': r['name'],
        'specialty': 'طب وتجميل الأسنان',
        'area': r['area'], 'address': r['address'],
        'phones': r['phones'], 'hours': r['hours'],
        'lat': r['lat'], 'lon': r['lon'], 'map_url': r['map_url'],
        'source_name': r['source_name'], 'source_url': r['source_url'],
        'retrieved_at': r['retrieved_at'],
    })

existing = {(r['name'], r['area']) for r in rows}
for i, c in enumerate(CENTRES):
    if (c['name'], c['area']) in existing:
        continue
    s = slugify(c['name'], 900 + i)
    while s in used:
        s += 'x'
    used.add(s)
    rows.append({
        'slug': s, 'kind': 'centre', 'name': c['name'], 'specialty': 'طب وتجميل الأسنان',
        'area': c['area'], 'address': c['address'],
        'phones': [{'number': p, 'type': 'clinic', 'source': c['source_name']} for p in c['phones']],
        'hours': {}, 'lat': None, 'lon': None, 'map_url': None,
        'source_name': c['source_name'], 'source_url': c['source_url'], 'retrieved_at': NOW,
    })

def q(v):
    if v is None:
        return 'NULL'
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"

def stmt(r):
    return ("INSERT OR IGNORE INTO records (slug,kind,name,specialty,area,address,phones,hours,lat,lon,map_url,source_name,source_url,retrieved_at,status) VALUES ("
            + ','.join([q(r['slug']), q(r['kind']), q(r['name']), q(r['specialty']), q(r['area']), q(r['address']),
                        q(json.dumps(r['phones'], ensure_ascii=False)), q(json.dumps(r['hours'], ensure_ascii=False)),
                        q(r['lat']), q(r['lon']), q(r['map_url']), q(r['source_name']), q(r['source_url']),
                        q(r['retrieved_at']), q('published')]) + ');')

stmts = [stmt(r) for r in rows]
os.makedirs(f'{OUT}/seed', exist_ok=True)
head = "-- 0002_seed.sql — بيانات الغربية (توليد آلي من ملفات المصادر، كل صف بمصدره)\n-- كل الأوامر INSERT OR IGNORE، فالتشغيل المتكرر آمن.\n\n"
open(f'{OUT}/migrations/0002_seed.sql', 'w', encoding='utf-8').write(head + '\n'.join(stmts) + '\n')

CH = 90
for i in range(0, len(stmts), CH):
    part = i // CH + 1
    open(f'{OUT}/seed/chunk-{part:02d}.sql', 'w', encoding='utf-8').write('\n'.join(stmts[i:i + CH]) + '\n')

meta = [f"INSERT OR REPLACE INTO meta (key,value) VALUES ('last_import','{NOW}');",
        f"INSERT OR REPLACE INTO meta (key,value) VALUES ('record_count','{len(rows)}');"]
open(f'{OUT}/migrations/0003_meta.sql', 'w', encoding='utf-8').write('\n'.join(meta) + '\n')

print('rows', len(rows), 'chunks', (len(stmts) + CH - 1) // CH)
print('seed bytes', os.path.getsize(f'{OUT}/migrations/0002_seed.sql'))
print('kind counts', {k: sum(1 for r in rows if r['kind'] == k) for k in ('dentist', 'centre')})
print('with phone', sum(1 for r in rows if r['phones']))
