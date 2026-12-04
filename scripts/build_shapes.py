"""Build the launch shape library for Nebus from d3-celestial constellation lines.

Usage: python3 -I build_shapes.py <d3-celestial data dir> src/shared/data/shapes.json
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
    ("tau", "Taurus", "Taurus", 2, None,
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

# Real-sky observation data, keyed by shape id: best month at 9 pm, visible latitude
# band [south, north], and a pointer sentence. From the Wikipedia infobox of each IAU
# constellation. Copied into each shape as "observe".
OBSERVE = {
    "cru": (5, (-90, 20), "Follow the two bright Pointers, Alpha and Beta Centauri, to the small cross."),
    "lyr": (8, (-40, 90), "Vega, the brightest corner of the Summer Triangle, with a small parallelogram beside it."),
    "cas": (11, (-20, 90), "A bright W on the other side of Polaris from the Big Dipper."),
    "crb": (7, (-50, 90), "A small arc of stars halfway between Arcturus and Vega."),
    "aql": (8, (-75, 90), "Altair, the southern corner of the Summer Triangle, between two fainter stars."),
    "umi": (6, (-10, 90), "The Big Dipper's two pointer stars lead to Polaris, the tip of its handle."),
    "uma": (4, (-30, 90), "Seven bright stars shaped like a ladle, high in the northern sky."),
    "cyg": (9, (-40, 90), "Deneb, a corner of the Summer Triangle, heads a cross along the Milky Way."),
    "leo": (4, (-65, 90), "Follow the Big Dipper's pointer stars away from Polaris to a backward question mark."),
    "boo": (6, (-50, 90), "Follow the arc of the Big Dipper's handle to orange Arcturus."),
    "tau": (1, (-65, 90), "Follow Orion's belt away from Sirius to orange Aldebaran."),
    "gem": (2, (-60, 90), "Draw a line from Rigel through Betelgeuse to reach Castor and Pollux."),
    "ori": (1, (-75, 85), "Three bright stars in a row mark the belt, between red Betelgeuse and blue Rigel."),
    "sco": (7, (-90, 40), "A long curved hook of stars with red Antares at its heart."),
    "sgr": (8, (-90, 55), "Just east of the Scorpion's tail, where the Milky Way is brightest."),
}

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
    # Bootes: the kite (Arcturus, Izar, Delta, Nekkar, Seginus), head and leg. Rho and Muphrid
    # sit too close to Izar and Arcturus for MIN_GAP, and automatic merging loses the kite.
    "boo": [(69673, 72105), (72105, 74666), (74666, 73555), (73555, 71075), (71075, 69673),
            (71075, 69732), (69673, 71795)],
    # Scorpius: claws to Antares, body, curved tail and stinger, thinned for MIN_GAP.
    "sco": [(78820, 80763), (78265, 80763), (80763, 82396), (82396, 84143), (84143, 86228),
            (86228, 85927)],
}
# Keep in sync with src/server/generator/params.ts.
MIN_SKY_GAP = 0.09  # smallest distance between two sky stars
MIN_SCALE, MAX_SCALE = 0.55, 0.80  # figure scale range in the sky
SKY_MARGIN = 0.05
# Two stars of a normalized figure must stay MIN_SKY_GAP apart even at the smallest scale.
MIN_GAP = MIN_SKY_GAP / MIN_SCALE
MIN_STARS = 4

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


def keep_only(verts, edges, mags, keep_hips, hips):
    """Restrict an asterism to a forced list of stars."""
    alive = set(range(len(verts)))
    if keep_hips:
        for v in sorted(alive, key=lambda i: -mags[i]):
            if hips[v] not in keep_hips:
                edges = contract(v, edges)
                alive.discard(v)
    return sorted(alive), edges


def merge(keep, drop, edges):
    """Fold star `drop` into star `keep`: its segments now start from `keep`."""
    out = set()
    for a, b in edges:
        a, b = (keep if a == drop else a), (keep if b == drop else b)
        if a != b:
            out.add((min(a, b), max(a, b)))
    return out


def layout(verts, alive):
    return dict(zip(alive, normalize(project([verts[v] for v in alive]))))


def closest_pair(pos):
    return min(((a, b, math.dist(pos[a], pos[b])) for a, b in combinations(sorted(pos), 2)),
               key=lambda t: t[2])


def reduce_figure(verts, edges, mags, hips, alive):
    """Merge stars closer than MIN_GAP (the faintest goes), then trim to MAX_STARS.

    Merging comes first so crowded spots are thinned before detail elsewhere is dropped.
    Positions are renormalized after every step, because the bounding box can change.
    """
    alive, merged = list(alive), []
    while True:
        a, b, d = closest_pair(layout(verts, alive))
        if d < MIN_GAP:
            keep, drop = (a, b) if mags[a] <= mags[b] else (b, a)
            edges = merge(keep, drop, edges)
            alive.remove(drop)
            merged.append(f"{hips[drop]}->{hips[keep]}")
        elif len(alive) > MAX_STARS:
            # Drop the faintest star that is a leaf or a simple pass-through.
            cands = [v for v in alive if len(neighbors(v, edges)) <= 2]
            assert cands, "no removable star left"
            v = max(cands, key=lambda i: mags[i])
            edges = contract(v, edges)
            alive.remove(v)
        else:
            return sorted(alive), edges, merged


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


def symmetries(pts, tol=0.03):
    """Non-identity similarities mapping the star set onto itself: 'rot' and/or 'mirror'.

    The verifier also matches mirrored copies, so mirror symmetry matters too.
    """
    found = set()
    for i, j in combinations(range(len(pts)), 2):
        for p, q in ((i, j), (j, i)):
            # Map (pts0, pts1) onto (p, q), with or without a mirror.
            for mirror in (False, True):
                if (p, q) == (0, 1) and not mirror:
                    continue  # identity
                src = [complex(x, -y if mirror else y) for x, y in pts]
                s0, s1 = src[0], src[1]
                k = (complex(*pts[q]) - complex(*pts[p])) / (s1 - s0)
                mapped = [complex(*pts[p]) + k * (z - s0) for z in src]
                if all(min(abs(m - complex(*t)) for t in pts) < tol for m in mapped):
                    found.add("mirror" if mirror else "rot")
    return "+".join(sorted(found)) or "-"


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
        alive, edges = keep_only(verts, edges, mags, set(keep) if keep else None, hips)
    alive, edges, merged = reduce_figure(verts, edges, mags, hips, alive)
    remap = {old: new for new, old in enumerate(alive)}
    pts = normalize(project([verts[v] for v in alive]))
    new_edges = sorted((min(remap[a], remap[b]), max(remap[a], remap[b])) for a, b in edges)
    stars = [{"x": pts[i][0], "y": pts[i][1], "mag": mags[v], "hip": hips[v]} for i, v in enumerate(alive)]
    decs = [by_hip[hips[v]]["geometry"]["coordinates"][1] for v in alive]
    min_gap = min(math.dist(pts[a], pts[b]) for a, b in combinations(range(len(pts)), 2))
    assert min_gap >= MIN_GAP, f"{sid}: two stars are too close ({min_gap:.3f})"
    assert MIN_STARS <= len(stars) <= MAX_STARS, f"{sid}: {len(stars)} stars"
    assert all(any(i in e for e in new_edges) for i in range(len(stars))), f"{sid}: isolated star"
    # Radius around the square's center: the figure fits the sky at any rotation if
    # radius * scale <= 0.5 - SKY_MARGIN.
    radius = max(math.dist(p, (0.5, 0.5)) for p in pts)
    max_scale = min(MAX_SCALE, (0.5 - SKY_MARGIN) / radius)
    assert max_scale >= MIN_SCALE, f"{sid}: too wide to fit even at scale {MIN_SCALE}"
    shapes.append({
        "id": sid, "name": name, "constellation": const, "source": "real",
        "credit": None, "difficulty": diff, "fact": fact,
        "observe": {"bestMonth": OBSERVE[sid][0], "latitudes": list(OBSERVE[sid][1]),
                    "pointer": OBSERVE[sid][2],
                    # Declination of the figure's center: midpoint of its stars' declinations.
                    "dec": round((max(decs) + min(decs)) / 2, 1)},
        "stars": stars, "edges": [list(e) for e in new_edges],
    })
    report.append((sid, len(stars), len(new_edges), is_connected(len(stars), new_edges),
                   round(min_gap, 3), round(radius, 3), round(max_scale, 3), symmetries(pts),
                   " ".join(merged)))

json.dump({
    "version": 1,
    "coords": "unit square, x right, y down, as seen in the sky",
    "attribution": "Constellation lines and magnitudes from d3-celestial by Olaf Frohn (BSD-3-Clause)",
    "shapes": shapes,
}, open(OUT, "w"), indent=2)

assert len(shapes) == len(SELECTION)
print(f"MIN_GAP = {MIN_GAP:.4f}")
print("id    stars edges connected min_gap radius max_scale symmetry merged (dropped->kept HIP)")
for r in report:
    print(f"{r[0]:5} {r[1]:5} {r[2]:5} {str(r[3]):9} {r[4]:7} {r[5]:6} {r[6]:9} {r[7]:8} {r[8]}")
