"""Build the launch shape library for Nebus from d3-celestial constellation lines.

Usage: python3 -I build_shapes.py data/ shapes.json
"""
import json
import math
import sys
from itertools import combinations

DATA_DIR, OUT = sys.argv[1], sys.argv[2]
MAX_STARS = 10

# Launch selection: id, display name, constellation, difficulty (1 easy .. 4 hard),
# optional forced star subset (HIP ids) for asterisms, and a one-line fact.
SELECTION = [
    ("cru", "Southern Cross", "Crux", 1, None,
     "The smallest of the 88 constellations, and it appears on several national flags."),
    ("lyr", "Lyra", "Lyra", 1, None,
     "Its brightest star, Vega, was the North Star about 14,000 years ago and will be again."),
    ("cas", "Cassiopeia", "Cassiopeia", 1, None,
     "Its W shape circles the North Star and never sets for most of Europe."),
    ("crb", "Northern Crown", "Corona Borealis", 2, None,
     "Home of T Coronae Borealis, a star that flares up to naked-eye brightness about every 80 years."),
    ("aql", "Aquila", "Aquila", 2, None,
     "Altair, its brightest star, spins so fast that it is flattened at the poles."),
    ("umi", "Little Dipper", "Ursa Minor", 2, None,
     "Polaris, at the tip of its handle, sits less than one degree from the north celestial pole."),
    ("uma", "Big Dipper", "Ursa Major", 2,
     [54061, 53910, 58001, 59774, 62956, 65378, 67301],
     "Follow the two stars at the end of its bowl to find Polaris."),
    ("cyg", "Cygnus", "Cygnus", 3, None,
     "Deneb, the swan's tail, is one of the most luminous stars visible to the naked eye."),
    ("leo", "Leo", "Leo", 3, None,
     "The Leonid meteor shower seems to come from Leo every November."),
    ("boo", "Bootes", "Bootes", 3, None,
     "Arcturus is the brightest star of the northern celestial hemisphere."),
    ("tau", "Taurus", "Taurus", 3, None,
     "The Pleiades and the Hyades, two famous star clusters, both sit in Taurus."),
    ("gem", "Gemini", "Gemini", 3, None,
     "Castor looks like one star but is a system of six stars."),
    ("ori", "Orion", "Orion", 4, None,
     "Betelgeuse, its red shoulder, is a supergiant that will one day explode as a supernova."),
    ("sco", "Scorpius", "Scorpius", 4, None,
     "Antares means rival of Mars, after its red color."),
    ("sgr", "Teapot", "Sagittarius", 4,
     [88635, 89931, 90185, 90496, 92041, 92855, 93506, 93864],
     "The center of our galaxy lies just beyond the spout of the Teapot."),
]

# Hand-drawn figures (HIP id pairs) where automatic simplification loses the classic outline.
OVERRIDES = {
    # Orion: head, shoulders, belt, feet.
    "ori": [(26207, 27989), (26207, 25336), (27989, 26727), (25336, 25930), (26727, 26311),
            (26311, 25930), (26727, 27366), (25930, 24436)],
    # Taurus: the Hyades V without the crowded cluster core, plus both horns.
    "tau": [(18724, 20205), (20205, 20455), (20455, 20889), (20889, 25428), (20205, 21421),
            (21421, 26451)],
    # Sagittarius Teapot: spout, body, lid, handle.
    "sgr": [(88635, 89931), (89931, 90185), (90185, 88635), (89931, 92041), (92041, 93506),
            (93506, 90185), (89931, 90496), (90496, 92041), (92041, 92855), (92855, 93864),
            (93864, 93506)],
}
MIN_GAP = 0.065  # smallest allowed distance between two stars of a figure, in unit-square units

lines = {f["id"]: f for f in json.load(open(f"{DATA_DIR}/constellations.lines.json"))["features"]}
catalog = json.load(open(f"{DATA_DIR}/stars.6.json"))["features"]
by_hip = {s["id"]: s for s in catalog}
ABBR = {"Southern Cross": "Cru", "Lyra": "Lyr", "Cassiopeia": "Cas", "Northern Crown": "CrB",
        "Aquila": "Aql", "Little Dipper": "UMi", "Big Dipper": "UMa", "Cygnus": "Cyg", "Leo": "Leo",
        "Bootes": "Boo", "Taurus": "Tau", "Gemini": "Gem", "Orion": "Ori", "Scorpius": "Sco",
        "Teapot": "Sgr"}


def ang_dist(a, b):
    """Great-circle distance in degrees between (ra, dec) points given in degrees."""
    ra1, de1, ra2, de2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    c = math.sin(de1) * math.sin(de2) + math.cos(de1) * math.cos(de2) * math.cos(ra1 - ra2)
    return math.degrees(math.acos(max(-1.0, min(1.0, c))))


def match_star(p):
    """Find the catalog star (hip, mag) closest to a line vertex."""
    best = min(catalog, key=lambda s: ang_dist(p, s["geometry"]["coordinates"]))
    d = ang_dist(p, best["geometry"]["coordinates"])
    return (best["id"], best["properties"]["mag"]) if d < 0.1 else (None, 6.0)


def build_graph(feature):
    """Turn MultiLineString polylines into a vertex list and an undirected edge set."""
    verts, index, edges = [], {}, set()
    for poly in feature["geometry"]["coordinates"]:
        ids = []
        for p in poly:
            key = (round(p[0], 3), round(p[1], 3))
            if key not in index:
                index[key] = len(verts)
                verts.append(key)
            ids.append(index[key])
        for a, b in zip(ids, ids[1:]):
            if a != b:
                edges.add((min(a, b), max(a, b)))
    return verts, edges


def neighbors(v, edges):
    return [b if a == v else a for a, b in edges if v in (a, b)]


def contract(v, edges):
    """Remove vertex v; a degree-2 vertex is bridged so the outline stays continuous."""
    nb = neighbors(v, edges)
    edges = {e for e in edges if v not in e}
    if len(nb) == 2:
        a, b = sorted(nb)
        edges.add((a, b))
    return edges


def simplify(verts, edges, mags, keep_hips, hips):
    alive = set(range(len(verts)))
    if keep_hips:
        for v in sorted(alive, key=lambda i: -mags[i]):
            if hips[v] not in keep_hips:
                edges = contract(v, edges)
                alive.discard(v)
    while len(alive) > MAX_STARS:
        # Drop the faintest star that is a leaf or a simple pass-through.
        cands = [v for v in alive if len(neighbors(v, edges)) <= 2]
        v = max(cands, key=lambda i: mags[i])
        edges = contract(v, edges)
        alive.discard(v)
    return sorted(alive), edges


def project(points):
    """Gnomonic projection around the centroid, east to the left, north up, y down on screen."""
    xs = [math.cos(math.radians(d)) * math.cos(math.radians(r)) for r, d in points]
    ys = [math.cos(math.radians(d)) * math.sin(math.radians(r)) for r, d in points]
    zs = [math.sin(math.radians(d)) for r, d in points]
    cx, cy, cz = sum(xs), sum(ys), sum(zs)
    ra0 = math.atan2(cy, cx)
    de0 = math.atan2(cz, math.hypot(cx, cy))
    out = []
    for r, d in points:
        r, d = math.radians(r), math.radians(d)
        cosc = math.sin(de0) * math.sin(d) + math.cos(de0) * math.cos(d) * math.cos(r - ra0)
        xi = math.cos(d) * math.sin(r - ra0) / cosc
        eta = (math.cos(de0) * math.sin(d) - math.sin(de0) * math.cos(d) * math.cos(r - ra0)) / cosc
        out.append((-xi, -eta))
    return out


def normalize(pts):
    """Fit into the unit square, keep aspect ratio, center the short side."""
    minx, maxx = min(p[0] for p in pts), max(p[0] for p in pts)
    miny, maxy = min(p[1] for p in pts), max(p[1] for p in pts)
    span = max(maxx - minx, maxy - miny)
    ox = (1 - (maxx - minx) / span) / 2
    oy = (1 - (maxy - miny) / span) / 2
    return [(round(ox + (x - minx) / span, 4), round(oy + (y - miny) / span, 4)) for x, y in pts]


def is_connected(n, edges):
    seen, stack = {0}, [0]
    while stack:
        v = stack.pop()
        for w in neighbors(v, edges):
            if w not in seen:
                seen.add(w)
                stack.append(w)
    return len(seen) == n


def self_similar(pts, tol=0.03):
    """True if a non-identity similarity maps the point set onto itself (symmetric shape)."""
    a0, b0 = complex(*pts[0]), complex(*pts[1])
    for i, j in combinations(range(len(pts)), 2):
        for p, q in ((i, j), (j, i)):
            if (p, q) == (0, 1):
                continue
            # Map (pts0, pts1) onto (p, q), with or without a mirror.
            for mirror in (False, True):
                src = [complex(x, -y if mirror else y) for x, y in pts]
                s0, s1 = src[0], src[1]
                k = (complex(*pts[q]) - complex(*pts[p])) / (s1 - s0)
                mapped = [complex(*pts[p]) + k * (z - s0) for z in src]
                if all(min(abs(m - complex(*t)) for t in pts) < tol for m in mapped):
                    if mirror:
                        continue  # mirrored copies cannot appear in the sky, only rotations matter
                    return True
    return False


shapes, report = [], []
for sid, name, const, diff, keep, fact in SELECTION:
    if sid in OVERRIDES:
        hips = sorted({h for pair in OVERRIDES[sid] for h in pair})
        verts = [tuple(by_hip[h]["geometry"]["coordinates"]) for h in hips]
        mags = [by_hip[h]["properties"]["mag"] for h in hips]
        edges = {(min(hips.index(a), hips.index(b)), max(hips.index(a), hips.index(b)))
                 for a, b in OVERRIDES[sid]}
        alive = list(range(len(hips)))
    else:
        verts, edges = build_graph(lines[ABBR[name]])
        matched = [match_star(v) for v in verts]
        hips = [m[0] for m in matched]
        mags = [m[1] for m in matched]
        alive, edges = simplify(verts, edges, mags, set(keep) if keep else None, hips)
    remap = {old: new for new, old in enumerate(alive)}
    pts = normalize(project([verts[v] for v in alive]))
    new_edges = sorted((min(remap[a], remap[b]), max(remap[a], remap[b])) for a, b in edges)
    stars = [{"x": pts[i][0], "y": pts[i][1], "mag": mags[v], "hip": hips[v]} for i, v in enumerate(alive)]
    min_gap = min(math.dist(pts[a], pts[b]) for a, b in combinations(range(len(pts)), 2))
    assert min_gap >= MIN_GAP, f"{sid}: two stars are too close ({min_gap:.3f})"
    shapes.append({
        "id": sid, "name": name, "constellation": const, "source": "real",
        "credit": None, "difficulty": diff, "fact": fact,
        "stars": stars, "edges": [list(e) for e in new_edges],
    })
    report.append((sid, len(stars), len(new_edges), is_connected(len(stars), new_edges),
                   round(min_gap, 3), self_similar(pts)))

json.dump({
    "version": 1,
    "coords": "unit square, x right, y down, as seen in the sky",
    "attribution": "Constellation lines and magnitudes from d3-celestial by Olaf Frohn (BSD-3-Clause)",
    "shapes": shapes,
}, open(OUT, "w"), indent=2)

print("id    stars edges connected min_gap symmetric")
for r in report:
    print(f"{r[0]:5} {r[1]:5} {r[2]:5} {str(r[3]):9} {r[4]:7} {r[5]}")
