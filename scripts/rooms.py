# Draws the two room backgrounds: python scripts/rooms.py  ->  src/web/garage.svg, src/web/bedroom.svg
INK = "#15101c"
class Scene:
    def __init__(s): s.o = []
    def path(s, d, fill="none", w=4, stroke=INK, extra=""): s.o.append(f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{w}" {extra}/>')
    def rect(s, x, y, w, h, fill, r=0, sw=4): s.o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke-width="{sw}"/>')
    def circ(s, x, y, r, fill, sw=4): s.o.append(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" stroke-width="{sw}"/>')
    def save(s, name):
        open(f"src/web/{name}.svg", "w", encoding="utf8", newline="\n").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" stroke="{INK}" stroke-linecap="round" stroke-linejoin="round">' + "".join(s.o) + "</svg>\n")

g = Scene()  # the inventor's garage
g.rect(-10, -10, 1620, 1020, "#6b6372", sw=0)
for i, x in enumerate(range(0, 1600, 178)): g.rect(x, 60, 178, 760, ["#6b6372", "#645c6c", "#706775"][i % 3], sw=3)
g.rect(-10, -10, 1620, 72, "#4e4038")
for x in range(-60, 1700, 210): g.path(f"M{x} 62L{x+64} -10h44L{x+44} 62z", "#66544a")
g.path("M700 62v34M900 62v34"); g.path("M640 96h320l22 34H618z", "#4d5750"); g.rect(650, 130, 300, 13, "#e9f3e4", 6)
g.rect(26, 170, 270, 380, "#b9a884")  # tool board
for y in range(200, 540, 34):
    for x in range(52, 290, 34): g.circ(x, y, 2.4, "#8d7d5e", 0)
g.path("M70 220h64v26H70zM96 246h14v110H96z", "#8b5a3c"); g.path("M66 214h72v36H66z", "#828c95")
g.path("M190 210a26 26 0 1 0 34 0l-6 24h-22zM200 256h14v104h-14z", "#9aa5ad")
g.circ(104, 452, 46, "none", 11); g.circ(104, 452, 46, "none", 4); g.circ(104, 452, 24, "none", 7)
g.path("M176 420h92l-6 26-92 26z", "#a7b1b8"); g.path("M254 410h28v52h-28z", "#b4503c")
g.rect(960, 236, 560, 18, "#8a6a4a"); g.path("M1010 254v34l34-34M1470 254v34l-34-34", "#4d5750")  # shelf
for x, c, h in [(980, "#7fb069", 62), (1040, "#d98e4a", 50), (1094, "#6fa7c7", 70)]:
    g.rect(x, 236-h, 42, h, "#cfdde0", 8); g.rect(x+4, 236-h*.6, 34, h*.6-4, c, 5, 0); g.rect(x+3, 226-h, 36, 12, "#59606a", 3)
g.rect(1160, 162, 100, 74, "#a88457"); g.path("M1160 184h100M1200 162v22"); g.rect(1276, 148, 30, 88, "#a14a4a"); g.rect(1306, 160, 24, 76, "#4a6a8a"); g.path("M1336 236l16-82 26 5-16 77z", "#7a8a4a")
g.rect(1404, 170, 84, 66, "#8d99a2", 12); g.circ(1428, 200, 10, "#ffe45c"); g.circ(1464, 200, 10, "#ffe45c"); g.path("M1426 222h40M1446 170v-22"); g.circ(1446, 142, 7, "#d9534f")
g.rect(1330, 300, 290, 520, "#6d7a62")  # rolling door
for y in range(326, 820, 27): g.path(f"M1330 {y}h290", w=3)
g.rect(1316, 286, 18, 534, "#4e4038")
g.rect(-10, 800, 1620, 26, "#a9adb8"); g.rect(-10, 826, 1620, 184, "#39495a")  # bench
for x in range(20, 1600, 196): g.rect(x, 846, 172, 130, "#4d6074", 4); g.circ(x+150, 910, 7, "#c9d2d8", 3)
g.path("M60 800v-30h110v30zM76 770v-34h30v34M126 770v-34h30v34M156 752h52", "#b4643c"); g.path("M208 730v44", w=9)
g.rect(236, 716, 96, 84, "#7f6b4c"); g.path("M236 744h96M284 716v84M236 772h96")
g.path("M1050 700h26v34l34 66h-94l34-66z", "#d5e6e6"); g.path("M1036 760h54l20 40h-94z", "#8bcf6b"); g.path("M1044 698h38")
g.path("M1140 740h20v20a22 22 0 1 1-20 0z", "#e8a13c"); g.path("M1196 728h18v72h-18z", "#c65b8a")
g.rect(1240, 704, 150, 96, "#58705f", 8); g.rect(1254, 718, 82, 62, "#17271c", 5); g.path("M1260 750q10-30 20 0t20 0 20 0", stroke="#7df08f"); g.circ(1362, 734, 9, "#d9c7a0"); g.circ(1362, 764, 9, "#d9c7a0")
g.path("M1420 800l16-60 60-50", w=9, stroke="#8d99a2"); g.path("M1480 672l34 22-12 26-36-24z", "#ffe45c"); g.path("M1404 800h50v-10h-50z", "#59606a")
g.save("garage")

b = Scene()  # the bedroom
b.rect(-10, -10, 1620, 1020, "#ab9680", sw=0); b.rect(-10, -10, 1620, 30, "#c9b79f"); b.rect(-10, 868, 1620, 20, "#c9b79f"); b.rect(-10, 888, 1620, 130, "#6d5647")
for y in (922, 960): b.path(f"M0 {y}h1600", w=3)
for x in range(60, 1600, 230): b.path(f"M{x} 888v34M{x+110} 922v38M{x+40} 960v40", w=3)
b.path("M-10 40Q200 104 400 48T800 48T1200 48T1610 40", w=3)  # string lights
for i, x in enumerate(range(50, 1600, 100)): b.circ(x, 70 + (8 if i % 2 else -4), 8, ["#ffe45c", "#ff8a70", "#86d0f2"][i % 3], 3)
b.rect(34, 160, 190, 250, "#3a3466"); b.circ(129, 270, 46, "#e08a4a"); b.path("M60 296q70 26 140-52", w=9, stroke="#ffd9a0"); b.path("M70 366h118M92 386h74", stroke="#cfc6f0"); b.circ(70, 200, 3, "#fff", 0); b.circ(190, 196, 3, "#fff", 0)
b.path("M60 446l176 10-10 150-176-10z", "#b5533f"); b.path("M92 530v18M114 508v58M136 488v94M158 506v60M180 526v24", w=9, stroke="#ffe9c9")
b.rect(-10, 700, 300, 18, "#8a6547"); b.rect(-10, 718, 26, 160, "#74523a"); b.rect(258, 718, 26, 160, "#74523a")  # desk
for x, h, c in [(20, 84, "#a14a4a"), (46, 70, "#4a7a6a"), (72, 90, "#caa14a"), (98, 76, "#4a5f8a")]: b.rect(x, 700-h, 25, h, c)
b.circ(202, 632, 40, "#5f9fc4"); b.path("M176 616q18-18 34-6t-4 26-30-20zM210 650q14-12 24-4", "#79b06a", 3); b.path("M160 612a48 48 0 0 0 78 54M202 680v20M176 700h52")
b.path("M80 868c-6-86 10-108 56-108s62 22 56 108z", "#5b6fa8"); b.path("M100 868v-44h72v44M120 760q16-24 32 0")
b.rect(1070, 92, 280, 190, "#d8d2c4"); b.rect(1086, 108, 248, 158, "#1c2548"); b.circ(1276, 156, 24, "#f4efcf")
for x, y in [(1110, 136), (1160, 176), (1200, 130), (1130, 224), (1240, 226), (1300, 214)]: b.circ(x, y, 3, "#fff", 0)
b.path("M1210 108v158M1086 188h248"); b.path("M1046 80h328", w=9)
b.path("M1056 84h54q-6 110-34 216h-26zM1364 84h-54q6 110 34 216h26z", "#7a4a5c")
b.path("M1420 130l170 52-150 62z", "#3f7a5c"); b.path("M1452 170l22 7M1448 196l16 4", stroke="#f4efcf"); b.circ(1500, 184, 9, "#f4efcf", 0)
b.path("M1330 868V600q0-26 26-26h264v294z", "#8c4038"); b.path("M1362 868V622h258"); b.path("M1390 716q4-54 60-50h170v80h-226z", "#cfd9e6")  # bed
b.path("M1300 770q0-30 34-30h286v130H1300z", "#4f6a9a"); b.path("M1300 800q60-18 110 4t210-6"); b.rect(1300, 868, 26, 50, "#74523a")
b.rect(1096, 730, 150, 148, "#8a6547", 4); b.rect(1112, 750, 118, 46, "#74523a"); b.rect(1112, 808, 118, 46, "#74523a"); b.circ(1171, 773, 6, "#caa14a"); b.circ(1171, 831, 6, "#caa14a")
b.path("M1160 730v-54M1132 730q28-26 56 0z", "#59606a", 6); b.path("M1130 596h60l28 80h-116z", "#ffd98a"); b.path("M960 868q-10-26 18-32t60 2 50 30z", "#c98a4a")
b.save("bedroom")
