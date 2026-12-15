import json, re, sys, time, urllib.request, datetime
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
        except Exception:
            if i == tries - 1:
                return None
            time.sleep(1.5 * (i + 1))
    return None

def listing_pages(max_pages=25):
    slugs = []
    for p in range(1, max_pages + 1):
        url = f"{BASE}/medical-center/gharbia" + ("" if p == 1 else f"?page={p}")
        h = get(url)
        if not h:
            break
        found = re.findall(r'href="(/medical-center/[^"#?]+)"', h)
        new = [f for f in dict.fromkeys(found) if f not in slugs]
        if not new:
            break
        slugs.extend(new)
        time.sleep(0.3)
    return list(dict.fromkeys(slugs))

def parse_center(slug):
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
            for node in data.get("@graph", [data]):
                t = node.get("@type")
                if t in ("MedicalClinic", "MedicalBusiness", "Hospital", "Physician", "LocalBusiness"):
                    rec.setdefault("name", node.get("name"))
                    rec.setdefault("specialty_raw", node.get("medicalSpecialty"))
                    a = node.get("address") or {}
                    rec.setdefault("address", a.get("streetAddress"))
                    rec.setdefault("area", a.get("addressLocality"))
                    g = node.get("geo") or {}
                    rec.setdefault("lat", g.get("latitude"))
                    rec.setdefault("lon", g.get("longitude"))
                    rec.setdefault("map_url", node.get("hasMap"))
                    rec.setdefault("hours", node.get("openingHoursSpecification"))
                    rec.setdefault("description", node.get("description"))
    h1 = re.search(r'<h1[^>]*>([^<]{2,120})</h1>', h)
    if h1 and not rec.get("name"):
        rec["name"] = h1.group(1).strip()
    return rec

if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "slugs":
        s = listing_pages()
        json.dump({"count": len(s), "slugs": s}, open("/tmp/dk/cslugs.json", "w"), ensure_ascii=False)
        print(len(s))
    else:
        slugs = json.load(open("/tmp/dk/cslugs.json"))["slugs"]
        with open("/tmp/dk/centres.jsonl", "w", encoding="utf-8") as out:
            n = 0
            with ThreadPoolExecutor(max_workers=5) as ex:
                for rec in ex.map(parse_center, slugs):
                    out.write(json.dumps(rec, ensure_ascii=False) + "\n")
                    n += 1
            print("done", n)
