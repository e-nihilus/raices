"""Build the offline gazetteer and SVG outlines from Natural Earth GeoJSON."""
import json
import sys
from pathlib import Path

target = Path(__file__).resolve().parents[1] / "apps/mobile/assets/atlas"
target.mkdir(exist_ok=True)
countries, places = [json.loads(Path(p).read_text())["features"] for p in sys.argv[1:]]
names = {f["properties"]["ADM0_A3"]: f["properties"]["NAME_ES"] for f in countries}

def write(name, data):
    (target / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"))+"\n")

def simplify(points):
    # Douglas-Peucker, in hundredths of a degree.
    if len(points) <= 2:
        return points
    x, y = points[0]
    dx, dy = points[-1][0]-x, points[-1][1]-y
    length = dx*dx+dy*dy
    def distance(point):
        a,b = point[0]-x, point[1]-y
        t = min(1,max(0,(a*dx+b*dy)/length)) if length else 0
        return (a-t*dx)**2 + (b-t*dy)**2
    n = max(range(1,len(points)-1), key=lambda i: distance(points[i]))
    if distance(points[n]) <= 64:
        return [points[0],points[-1]]
    return simplify(points[:n+1])[:-1]+simplify(points[n:])

outlines=[]
for f in countries:
    geo=f["geometry"]
    polygons=geo["coordinates"]
    if geo["type"]=="Polygon":
        polygons=[polygons]
    for rings in polygons:
        pts=simplify([(round(x*100),round(-y*100)) for x,y in rings[0]])
        if len(pts)<4:
            continue
        xs,ys=zip(*pts)
        outlines.append([min(xs),min(ys),max(xs),max(ys),"M"+" ".join(f"{x},{y}" for x,y in pts[:-1])+"Z"])
write("outlines.json",outlines)
cities=[]
for f in places:
    p=f["properties"]
    x,y=f["geometry"]["coordinates"]
    name=p["NAME_ES"] or p["NAME"]
    country=names.get(p["ADM0_A3"]) or p["ADM0NAME"]
    label=" · ".join(dict.fromkeys(t for t in (name,p["ADM1NAME"],country) if t))
    cities.append([p["NE_ID"],label,round(x*100),round(-y*100)])
assert len(set(c[0] for c in cities))==len(cities)
write("cities.json",cities)
