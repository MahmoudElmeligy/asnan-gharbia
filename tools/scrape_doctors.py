import json, re, sys, time, urllib.request, urllib.error, datetime
from concurrent.futures import ThreadPoolExecutor

BASE = "https://dakatramisr.com"
UA = "Mozilla/5.0 (compatible; DentistDirectoryEG/1.0; +https://awel-shoghlana.workers.dev)"
NOW = datetime.datetime.now(datetime.timezone.utc).isoformat()

def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "ar,en"})
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:
            if i == tries - 1:
                return None
            time.sleep(1.5 * (i + 1))
    return None

def listing_pages(specialty="dentistry", gov="gharbia", max_pages=30):
    slugs = []
    for p in range(1, max_pages + 1):
        url = f"{BASE}/{specialty}/{gov}" + ("" if p == 1 else f"?page={p}")
        h = get(url)
        if not h:
            break
        found = re.findall(r'href="(/dr/[^"#?]+)"', h)
        new = [f for f in dict.fromkeys(found) if f not in slugs]
        if not new:
            break
        slugs.extend(new)
        time.sleep(0.4)
    return list(dict.fromkeys(slugs))

PHONE_RE = re.compile(r'(?:\+?20|0)(?:1[0125]\d{8}|4\d{7,8})')

def parse_doc(slug):
    url = BASE + slug
    h = get(url)
    if not h:
        return {"slug": slug, "source_url": url, "error": "fetch_failed"}
    rec = {"slug": slug, "source_url": url, "retrieved_at": NOW}
    m = re.search(r'<script[^>]*application/ld\+json[^>]*>(.*?)</script>', h, re.S)
    if m:
        try:
            data = json.loads(m.group(1))
        except Exception:
            data = None
        if data:
            graph = data.get("@graph", [data])
            for node in graph:
                if node.get("@type") == "Physician":
                    rec["name"] = node.get("name")
                    rec["alt_names"] = node.get("alternateName")
                    rec["specialty_raw"] = node.get("medicalSpecialty")
                    a = node.get("address") or {}
                    rec["address"] = a.get("streetAddress")
                    rec["area"] = a.get("addressLocality")
                    rec["governorate"] = a.get("addressRegion")
                    rec["postal"] = a.get("postalCode")
                    g = node.get("geo") or {}
                    rec["lat"] = g.get("latitude")
                    rec["lon"] = g.get("longitude")
                    rec["map_url"] = node.get("hasMap")
                    oh = node.get("openingHoursSpecification") or []
                    rec["hours"] = oh
                    rec["description"] = node.get("description")
                    rec["rating"] = None
                    rec["image"] = node.get("image")
    # phone numbers: prefer tel: links, else regex on visible text
    tels = re.findall(r'href="tel:([^"]+)"', h)
    if not tels:
        txt = re.sub(r"<script.*?</script>", " ", h, flags=re.S)
        txt = re.sub(r"<[^>]+>", " ", txt)
        txt = txt.replace("&nbsp;", " ")
        tels = PHONE_RE.findall(txt)
    norm = []
    for t in tels:
        d = re.sub(r"\D", "", t)
        if d.startswith("20"):
            d = "0" + d[2:]
        if 9 <= len(d) <= 11 and d not in norm:
            norm.append(d)
    rec["phones"] = norm
    wa = re.findall(r'wa\.me/(\d{9,15})|whatsapp\.com/send\?phone=(\d{9,15})', h)
    rec["whatsapp"] = sorted({x for tup in wa for x in tup if x})
    return rec

if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "slugs"
    if mode == "slugs":
        slugs = listing_pages()
        print(json.dumps({"count": len(slugs), "slugs": slugs}, ensure_ascii=False))
    elif mode == "docs":
        slugs = json.load(open("/tmp/dk/slugs.json"))["slugs"]
        out = open("/tmp/dk/dentists.jsonl", "w", encoding="utf-8")
        done = 0
        with ThreadPoolExecutor(max_workers=5) as ex:
            for rec in ex.map(parse_doc, slugs):
                out.write(json.dumps(rec, ensure_ascii=False) + "\n")
                done += 1
                if done % 25 == 0:
                    out.flush()
                    print(done, flush=True)
        out.close()
        print("done", done)
