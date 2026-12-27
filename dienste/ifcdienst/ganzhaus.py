"""Ein erfundenes Zweifamilienhaus als IFC, so vollständig wie ein üblicher Bestandsplan (25.12.2026): Keller, Erdgeschoss, Obergeschoss und ein leerer Dachraum unter
einem Satteldach; Außenwände mit Schichten, Fenster, Türen, Innenwände, Räume, Decken. Für die Prüfung des IFC-Dienstes und als Datei für die Abläufe
(test_dienst.py <Ordner> legt sie als ganzhaus.ifc ab) – erfunden, kein Haus eines Kunden."""
import numpy as np
import ifcopenshell
import ifcopenshell.api

run = ifcopenshell.api.run


def schreiben(pfad: str, planung: str | None = None, hof: bool = False) -> None:
    """`planung`: dorthin kommt die Planung desselben Hauses (dieselben Kennungen) – unter dem Dach stehen zwei Räume (Dachausbau).
    `hof`: Neben dem Haus steht ein zweites Gebäude – zwei Geschosse, Flachdach, kein Keller, dieselben Geschossnamen auf derselben Höhe."""
    f = run("project.create_file", version="IFC4")
    pr = run("root.create_entity", f, ifc_class="IfcProject", name="Bestand Musterweg 7"); run("unit.assign_unit", f)
    mo = run("context.add_context", f, context_type="Model"); ko = run("context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=mo)
    geb = run("root.create_entity", f, ifc_class="IfcBuilding", name="Wohnhaus Musterweg 7"); run("aggregate.assign_object", f, products=[geb], relating_object=pr)
    L, B, D = 10.5, 8.5, 0.4
    G = {}
    for name, z, h in (("KG", -2.5, 2.3), ("EG", 0.0, 2.75), ("OG", 2.95, 2.75), ("DG", 5.9, 2.5)):
        s = run("root.create_entity", f, ifc_class="IfcBuildingStorey", name=name); s.Elevation = z * 1000
        run("aggregate.assign_object", f, products=[s], relating_object=geb); G[name] = (s, z, h)
    def satz(name, l):
        m = run("material.add_material_set", f, name=name, set_type="IfcMaterialLayerSet")
        for n, d in l: run("material.edit_layer", f, layer=run("material.add_layer", f, layer_set=m, material=run("material.add_material", f, name=n)), attributes={"LayerThickness": d})
        return m
    AW = satz("AW 40", [("Außenputz", 20.0), ("Mauerwerk Hohlblock", 365.0), ("Innenputz", 15.0)]); KW = satz("KW 36,5", [("Beton", 365.0)]); IW24 = satz("IW 24", [("Innenputz", 15.0), ("Mauerwerk", 240.0), ("Innenputz", 15.0)]); IW11 = satz("IW 11,5", [("Innenputz", 15.0), ("Mauerwerk", 115.0), ("Innenputz", 15.0)]); DE = satz("Decke 20", [("Stahlbeton", 200.0)])
    def lage(x, y, z, g=0):
        m = np.eye(4); c, s = np.cos(np.radians(g)), np.sin(np.radians(g)); m[:2, :2] = ((c, -s), (s, c)); m[:3, 3] = (x, y, z); return m
    def wand(name, g, x, y, laenge, dick, dreh, aussen, mat, fenster=(), tueren=()):
        s, z, h = G[g]; w = run("root.create_entity", f, ifc_class="IfcWall", name=name); run("spatial.assign_container", f, products=[w], relating_structure=s)
        run("geometry.assign_representation", f, product=w, representation=run("geometry.add_wall_representation", f, context=ko, length=laenge, height=h, thickness=dick)); run("geometry.edit_object_placement", f, product=w, matrix=lage(x, y, z, dreh))
        run("pset.edit_pset", f, pset=run("pset.add_pset", f, product=w, name="Pset_WallCommon"), properties={"IsExternal": aussen, "LoadBearing": dick > 0.2}); run("material.assign_material", f, products=[w], type="IfcMaterialLayerSetUsage", material=mat)
        m0 = lage(x, y, z, dreh)
        for art, liste in (("IfcWindow", fenster), ("IfcDoor", tueren)):
            for pos, b, ho, br in liste:
                o = run("root.create_entity", f, ifc_class="IfcOpeningElement", name="Öffnung"); run("geometry.assign_representation", f, product=o, representation=run("geometry.add_wall_representation", f, context=ko, length=b, height=ho, thickness=dick + 0.2))
                run("geometry.edit_object_placement", f, product=o, matrix=m0 @ lage(pos, -0.1, br)); run("feature.add_feature", f, feature=o, element=w)
                e = run("root.create_entity", f, ifc_class=art, name=f"{'Fenster' if art == 'IfcWindow' else 'Tür'} {b:.2f} x {ho:.2f}".replace(".", ",")); e.OverallWidth, e.OverallHeight = b * 1000, ho * 1000
                run("spatial.assign_container", f, products=[e], relating_structure=s); run("geometry.assign_representation", f, product=e, representation=run("geometry.add_wall_representation", f, context=ko, length=b, height=ho, thickness=0.08)); run("geometry.edit_object_placement", f, product=e, matrix=m0 @ lage(pos, dick / 2, br))
                run("feature.add_filling", f, opening=o, element=e)
    for g in ("KG", "EG", "OG"):
        m = KW if g == "KG" else AW; d = 0.365 if g == "KG" else D; F = lambda *p: [(x, 1.26, 1.38, 0.9) for x in p] if g != "KG" else [(x, 0.8, 0.5, 1.6) for x in p]
        wand(f"Außenwand Süd {g}", g, 0, 0, L, d, 0, True, m, F(1.0, 4.4, 7.8)); wand(f"Außenwand Nord {g}", g, 0, B - d, L, d, 0, True, m, F(1.0, 7.8), [(4.6, 1.01, 2.1, 0)] if g == "EG" else [])
        wand(f"Außenwand West {g}", g, d, d, B - 2 * d, d, 90, True, m, F(3.0)); wand(f"Außenwand Ost {g}", g, L, d, B - 2 * d, d, 90, True, m, F(1.0, 5.0))
        wand(f"Mittelwand {g}", g, d, 4.2, L - 2 * d, 0.27, 0, False, IW24, (), [(1.5, 0.885, 2.01, 0), (6.8, 0.885, 2.01, 0)])
        if g != "KG": wand(f"Trennwand {g} Süd", g, 5.3, d, 4.2 - d, 0.145, 90, False, IW11, (), [(1.4, 0.885, 2.01, 0)]); wand(f"Trennwand {g} Nord", g, 3.6, 4.47, B - d - 4.47, 0.145, 90, False, IW11, (), [(1.4, 0.885, 2.01, 0)]); wand(f"Trennwand {g} Bad", g, 7.2, 4.47, B - d - 4.47, 0.145, 90, False, IW11, (), [(1.4, 0.76, 2.01, 0)])
    def platte(name, g, z, d, mat, typ, x=0.0, L=L, B=B):
        e = run("root.create_entity", f, ifc_class="IfcSlab", name=name, predefined_type=typ); run("spatial.assign_container", f, products=[e], relating_structure=G[g][0])
        p = f.createIfcArbitraryClosedProfileDef("AREA", None, f.createIfcPolyline([f.createIfcCartesianPoint(q) for q in ((0., 0.), (L * 1000, 0.), (L * 1000, B * 1000), (0., B * 1000), (0., 0.))]))
        zug = f.createIfcExtrudedAreaSolid(p, f.createIfcAxis2Placement3D(f.createIfcCartesianPoint((0., 0., 0.))), f.createIfcDirection((0., 0., 1.)), d * 1000); run("geometry.assign_representation", f, product=e, representation=f.createIfcShapeRepresentation(ko, "Body", "SweptSolid", [zug])); run("geometry.edit_object_placement", f, product=e, matrix=lage(x, 0, z)); run("material.assign_material", f, products=[e], type="IfcMaterialLayerSet", material=mat)
    platte("Bodenplatte", "KG", -2.7, 0.2, DE, "BASESLAB"); platte("Decke über KG", "KG", -0.2, 0.2, DE, "FLOOR"); platte("Decke über EG", "EG", 2.75, 0.2, DE, "FLOOR"); platte("Decke über OG", "OG", 5.7, 0.2, DE, "FLOOR")
    m = B / 2 * 1000; h = m * 0.7
    for name, p in (("Dachfläche Süd", [(-500., -350.), (m, h), (m, h + 220), (-500., -130.)]), ("Dachfläche Nord", [(B * 1000 + 500, -350.), (B * 1000 + 500, -130.), (m, h + 220), (m, h)])):
        e = run("root.create_entity", f, ifc_class="IfcSlab", name=name, predefined_type="ROOF"); run("spatial.assign_container", f, products=[e], relating_structure=G["DG"][0])
        pr2 = f.createIfcArbitraryClosedProfileDef("AREA", None, f.createIfcPolyline([f.createIfcCartesianPoint(q) for q in p + p[:1]])); ax = f.createIfcAxis2Placement3D(f.createIfcCartesianPoint((0., 0., 0.)), f.createIfcDirection((1., 0., 0.)), f.createIfcDirection((0., 1., 0.)))
        run("geometry.assign_representation", f, product=e, representation=f.createIfcShapeRepresentation(ko, "Body", "SweptSolid", [f.createIfcExtrudedAreaSolid(pr2, ax, f.createIfcDirection((0., 0., 1.)), L * 1000)])); run("geometry.edit_object_placement", f, product=e, matrix=lage(0, 0, 5.9))
    def raum(nr, name, g, x0, y0, x1, y1):
        s, z, ho = G[g]; r = run("root.create_entity", f, ifc_class="IfcSpace", name=nr); r.LongName = name; run("aggregate.assign_object", f, products=[r], relating_object=s)
        p = f.createIfcArbitraryClosedProfileDef("AREA", None, f.createIfcPolyline([f.createIfcCartesianPoint((a * 1000, b * 1000)) for a, b in ((x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0))]))
        run("geometry.assign_representation", f, product=r, representation=f.createIfcShapeRepresentation(ko, "Body", "SweptSolid", [f.createIfcExtrudedAreaSolid(p, f.createIfcAxis2Placement3D(f.createIfcCartesianPoint((0., 0., 0.))), f.createIfcDirection((0., 0., 1.)), (ho - 0.15) * 1000)])); run("geometry.edit_object_placement", f, product=r, matrix=lage(0, 0, z))
    for g, n in (("EG", 0), ("OG", 1)):
        raum(f"{n}.01", "Wohnen", g, D, D, 5.155, 4.2); raum(f"{n}.02", "Schlafen", g, 5.3, D, L - D, 4.2); raum(f"{n}.03", "Küche", g, D, 4.47, 3.455, B - D); raum(f"{n}.04", "Flur", g, 3.6, 4.47, 7.055, B - D); raum(f"{n}.05", "Bad", g, 7.2, 4.47, L - D, B - D)
    raum("-1.01", "Keller Süd", "KG", 0.365, 0.365, L - 0.365, 4.2); raum("-1.02", "Keller Nord", "KG", 0.365, 4.47, L - 0.365, B - 0.365)
    if hof:
        g2 = run("root.create_entity", f, ifc_class="IfcBuilding", name="Hinterhaus"); run("aggregate.assign_object", f, products=[g2], relating_object=pr)
        X, L2, B2 = 30.0, 8.0, 6.0
        for name, z in (("EG", 0.0), ("OG", 2.95)):
            s2 = run("root.create_entity", f, ifc_class="IfcBuildingStorey", name=name); s2.Elevation = z * 1000; run("aggregate.assign_object", f, products=[s2], relating_object=g2); k = f"H{name}"; G[k] = (s2, z, 2.75)
            wand(f"Hinterhaus Süd {name}", k, X, 0, L2, D, 0, True, AW, [(1.0, 1.26, 1.38, 0.9)]); wand(f"Hinterhaus Nord {name}", k, X, B2 - D, L2, D, 0, True, AW)
            wand(f"Hinterhaus West {name}", k, X + D, D, B2 - 2 * D, D, 90, True, AW); wand(f"Hinterhaus Ost {name}", k, X + L2, D, B2 - 2 * D, D, 90, True, AW); raum(f"H.{name}", "Werkstatt", k, X + D, D, X + L2 - D, B2 - D)
        platte("Bodenplatte Hinterhaus", "HEG", -0.2, 0.2, DE, "BASESLAB", X, L2, B2); platte("Decke Hinterhaus", "HEG", 2.75, 0.2, DE, "FLOOR", X, L2, B2); platte("Flachdach Hinterhaus", "HOG", 5.7, 0.2, DE, "ROOF", X, L2, B2)
    f.write(pfad)
    if planung: raum("2.01", "Studio", "DG", 1.5, D, L - D, 4.2); raum("2.02", "Zimmer", "DG", 1.5, 4.47, L - D, B - 1.5); f.write(planung)
