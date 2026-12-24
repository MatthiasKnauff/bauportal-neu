"""Test des IFC-Dienstes mit einer selbst erzeugten kleinen IFC-Datei (zwei Geschosse, Wände, Decke, Fenster, Tür, Raum)."""
import os
import sys
import tempfile

os.environ["DIENST_SCHLUESSEL"] = "test"
import numpy  # noqa: E402
import ifcopenshell  # noqa: E402
import ifcopenshell.api  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import dienst  # noqa: E402

run = ifcopenshell.api.run


def testdatei(pfad: str, og_wand_laenge: float = 6.0, mit_tuer: bool = True, georeferenz: bool = False, schichten_aw=(("Außenputz", 20.0), ("Mauerwerk", 365.0), ("Innenputz", 15.0))) -> None:
    f = ifcopenshell.api.run("project.create_file", version="IFC4")
    projekt = run("root.create_entity", f, ifc_class="IfcProject", name="Test")
    run("unit.assign_unit", f)   # Millimeter, wie viele CAD-Programme
    modell = run("context.add_context", f, context_type="Model")
    koerper = run("context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=modell)
    if georeferenz:   # Norden zeigt in Modell-x; Ursprung an einem Punkt in Essen (Rechts-/Hochwert in mm wie die Datei), x-Achse nach Norden
        modell.TrueNorth = f.createIfcDirection((1.0, 0.0))
        crs = f.createIfcProjectedCRS(Name="EPSG:25832")
        f.createIfcMapConversion(SourceCRS=modell, TargetCRS=crs, Eastings=362000000.0, Northings=5702000000.0, OrthogonalHeight=80000.0,
                                 XAxisAbscissa=0.0, XAxisOrdinate=1.0, Scale=1.0)
    gelaende = run("root.create_entity", f, ifc_class="IfcSite", name="Grundstück")
    haus = run("root.create_entity", f, ifc_class="IfcBuilding", name="Wohnhaus")
    run("aggregate.assign_object", f, products=[gelaende], relating_object=projekt)
    run("aggregate.assign_object", f, products=[haus], relating_object=gelaende)
    etagen = {}
    for name, hoehe in (("EG", 0.0), ("OG", 2850.0)):
        s = run("root.create_entity", f, ifc_class="IfcBuildingStorey", name=name)
        s.Elevation = hoehe
        run("aggregate.assign_object", f, products=[s], relating_object=haus)
        etagen[name] = s

    def bauteil(klasse, name, etage, **mehr):
        e = run("root.create_entity", f, ifc_class=klasse, name=name, **mehr)
        run("spatial.assign_container", f, products=[e], relating_structure=etagen[etage])
        return e

    def wand(name, etage, laenge, aussen, flaeche=None, lage=(0.0, 0.0, 0.0)):
        w = bauteil("IfcWall", name, etage)
        rep = run("geometry.add_wall_representation", f, context=koerper, length=laenge, height=2.75, thickness=0.365)
        run("geometry.assign_representation", f, product=w, representation=rep)
        # eigene Lage je Wand (m): sonst lägen alle im Ursprung übereinander – im 3D-Bild in derselben Ebene, ein Klick träfe mal die eine, mal die andere
        matrix = numpy.eye(4); matrix[0:3, 3] = lage
        run("geometry.edit_object_placement", f, product=w, matrix=matrix)
        p = run("pset.add_pset", f, product=w, name="Pset_WallCommon")
        run("pset.edit_pset", f, pset=p, properties={"IsExternal": aussen, **({"LoadBearing": True} if aussen else {})})
        if flaeche:
            q = run("pset.add_qto", f, product=w, name="Qto_WallBaseQuantities")
            run("pset.edit_qto", f, qto=q, properties={"NetSideArea": flaeche})
        return w

    aw = wand("Außenwand Nord", "EG", 8.0, True, flaeche=22.0)
    schichten = run("material.add_material_set", f, name="AW 36,5", set_type="IfcMaterialLayerSet")
    for name, dicke in schichten_aw:
        schicht = run("material.add_layer", f, layer_set=schichten, material=run("material.add_material", f, name=name))
        run("material.edit_layer", f, layer=schicht, attributes={"LayerThickness": dicke})
    run("material.assign_material", f, products=[aw], type="IfcMaterialLayerSetUsage", material=schichten)
    wand("Innenwand Flur", "EG", 4.0, False, lage=(2.0, 3.0, 0.0))   # ohne Mengenangabe: Fläche aus der Geometrie
    wand("Außenwand OG", "OG", og_wand_laenge, True, lage=(0.0, 0.0, 2.85))
    decke = bauteil("IfcSlab", "Decke über EG", "EG", predefined_type="FLOOR")
    q = run("pset.add_qto", f, product=decke, name="Qto_SlabBaseQuantities")
    run("pset.edit_qto", f, qto=q, properties={"NetArea": 96.5})
    fenster = bauteil("IfcWindow", "Fenster 1,26 x 1,38", "EG")
    fenster.OverallWidth, fenster.OverallHeight = 1260.0, 1380.0
    oeffnung = run("root.create_entity", f, ifc_class="IfcOpeningElement", name="Öffnung Fenster")
    run("feature.add_feature", f, feature=oeffnung, element=aw)
    run("feature.add_filling", f, opening=oeffnung, element=fenster)   # das Fenster sitzt in der Außenwand Nord
    if mit_tuer:
        bauteil("IfcDoor", "Haustür", "EG")
    bauteil("IfcFurniture", "Sofa", "EG")
    raum = run("root.create_entity", f, ifc_class="IfcSpace", name="0.01")
    raum.LongName = "Wohnen"
    run("aggregate.assign_object", f, products=[raum], relating_object=etagen["EG"])
    # Grundfläche des Raums (für den Grundriss): ein Körper 4 × 3 m neben der Innenwand
    rep = run("geometry.add_wall_representation", f, context=koerper, length=4.0, height=2.5, thickness=3.0)
    run("geometry.assign_representation", f, product=raum, representation=rep)
    matrix = numpy.eye(4); matrix[0:3, 3] = (2.0, 0.4, 0.0)
    run("geometry.edit_object_placement", f, product=raum, matrix=matrix)
    q = run("pset.add_qto", f, product=raum, name="Qto_SpaceBaseQuantities")
    run("pset.edit_qto", f, qto=q, properties={"NetFloorArea": 28.4})
    f.write(pfad)


def raumdatei(pfad: str, mit_raum: bool = False) -> None:
    """Ein Geschoss ohne Räume im Plan: vier Außenwände 6 × 5 m (30 cm) und eine Innenwand (10 cm) bei x = 3 m – zwei Raumflächen,
    2,70 × 4,40 m (11,88 m²) und 2,60 × 4,40 m (11,44 m²). mit_raum: der westliche steht als Raum im Plan, der östliche nicht."""
    f = ifcopenshell.api.run("project.create_file", version="IFC4")
    projekt = run("root.create_entity", f, ifc_class="IfcProject", name="Räume")
    run("unit.assign_unit", f)
    modell = run("context.add_context", f, context_type="Model")
    koerper = run("context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=modell)
    haus = run("root.create_entity", f, ifc_class="IfcBuilding", name="Haus ohne Räume")
    run("aggregate.assign_object", f, products=[haus], relating_object=projekt)
    eg = run("root.create_entity", f, ifc_class="IfcBuildingStorey", name="Erdgeschoss")
    run("aggregate.assign_object", f, products=[eg], relating_object=haus)
    for name, laenge, dicke, x, y, quer in (("Süd", 6.0, 0.3, 0, 0, False), ("Nord", 6.0, 0.3, 0, 4.7, False), ("West", 5.0, 0.3, 0.3, 0, True),
                                            ("Ost", 5.0, 0.3, 6.0, 0, True), ("Innen", 4.4, 0.1, 3.1, 0.3, True)):
        w = run("root.create_entity", f, ifc_class="IfcWall", name=f"Wand {name}")
        run("spatial.assign_container", f, products=[w], relating_structure=eg)
        rep = run("geometry.add_wall_representation", f, context=koerper, length=laenge, height=2.6, thickness=dicke)
        run("geometry.assign_representation", f, product=w, representation=rep)
        m = numpy.eye(4)
        if quer:   # entlang y: lokale x-Achse nach +y, die Dicke nach −x
            m[0:2, 0:2] = [[0, -1], [1, 0]]
        m[0:3, 3] = (x, y, 0.0)
        run("geometry.edit_object_placement", f, product=w, matrix=m)
    # ein Fenster in der Südwand (Brüstung 0,90 m, vor dem westlichen Raum) und eine Tür in der Innenwand
    for klasse, name, laenge, hoehe, x, y, z, quer in (("IfcWindow", "Fenster Süd", 1.2, 1.3, 1.0, 0.1, 0.9, False), ("IfcDoor", "Tür Flur", 0.9, 2.0, 3.1, 1.0, 0.0, True)):
        e = run("root.create_entity", f, ifc_class=klasse, name=name)
        run("spatial.assign_container", f, products=[e], relating_structure=eg)
        rep = run("geometry.add_wall_representation", f, context=koerper, length=laenge, height=hoehe, thickness=0.1)
        run("geometry.assign_representation", f, product=e, representation=rep)
        m = numpy.eye(4)
        if quer:
            m[0:2, 0:2] = [[0, -1], [1, 0]]
        m[0:3, 3] = (x, y, z)
        run("geometry.edit_object_placement", f, product=e, matrix=m)
    if mit_raum:
        raum = run("root.create_entity", f, ifc_class="IfcSpace", name="0.01")
        raum.LongName = "Küche"
        run("aggregate.assign_object", f, products=[raum], relating_object=eg)
        rep = run("geometry.add_wall_representation", f, context=koerper, length=2.7, height=2.5, thickness=4.4)
        run("geometry.assign_representation", f, product=raum, representation=rep)
        m = numpy.eye(4); m[0:3, 3] = (0.3, 0.3, 0.0)
        run("geometry.edit_object_placement", f, product=raum, matrix=m)
    f.write(pfad)


def dachdatei(pfad: str, umriss: bool = False) -> None:
    """Ein Haus mit Erdgeschoss und ausgebautem Dachgeschoss: je Geschoss eine Außenwand (90 und 32 m² als Mengenangabe) und ein Dach aus zwei Dachflächen ohne Mengenangabe, 10 m lang, je 4 m Grundmaß, 45° geneigt (lotrecht geschnitten): Es zählt die Fläche in
    der Neigung, 10 × 4 × √2 = 56,57 m² je Seite – nicht die 40 m² von oben. Eine Öffnung von 1 × 1 m Grundmaß geht mit 1,41 m² ab. `umriss`: dazu vier Außenwände, die
    9 × 7 m umschließen – das Dach steht ringsum 50 cm über."""
    f = ifcopenshell.api.run("project.create_file", version="IFC4")
    projekt = run("root.create_entity", f, ifc_class="IfcProject", name="Haus mit Dach")
    run("unit.assign_unit", f)
    modell = run("context.add_context", f, context_type="Model")
    koerper = run("context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=modell)
    haus = run("root.create_entity", f, ifc_class="IfcBuilding", name="Haus")
    run("aggregate.assign_object", f, products=[haus], relating_object=projekt)
    for name, hoehe, flaeche in (("Erdgeschoss", 0.0, 90.0), ("Dachgeschoss", 2850.0, 32.0)):
        dg = run("root.create_entity", f, ifc_class="IfcBuildingStorey", name=name)
        dg.Elevation = hoehe
        run("aggregate.assign_object", f, products=[dg], relating_object=haus)
        w = run("root.create_entity", f, ifc_class="IfcWall", name=f"Außenwände {name}")
        run("spatial.assign_container", f, products=[w], relating_structure=dg)
        run("geometry.assign_representation", f, product=w, representation=run("geometry.add_wall_representation", f, context=koerper, length=9.0 if umriss else 10.0, height=2.75, thickness=0.3))
        lage = numpy.eye(4); lage[2, 3] = hoehe / 1000
        lage[:2, 3] = (0.5, 0.5) if umriss else (0.0, 0.0)
        run("geometry.edit_object_placement", f, product=w, matrix=lage)
        run("pset.edit_pset", f, pset=run("pset.add_pset", f, product=w, name="Pset_WallCommon"), properties={"IsExternal": True})
        run("pset.edit_qto", f, qto=run("pset.add_qto", f, product=w, name="Qto_WallBaseQuantities"), properties={"NetSideArea": flaeche})

    def koerper_an(e, punkte, laenge):   # Querschnitt in der y-z-Ebene (mm), entlang x gezogen
        profil = f.createIfcArbitraryClosedProfileDef("AREA", None, f.createIfcPolyline([f.createIfcCartesianPoint(p) for p in punkte + punkte[:1]]))
        lage = f.createIfcAxis2Placement3D(f.createIfcCartesianPoint((0.0, 0.0, 0.0)), f.createIfcDirection((1.0, 0.0, 0.0)), f.createIfcDirection((0.0, 1.0, 0.0)))
        zug = f.createIfcExtrudedAreaSolid(profil, lage, f.createIfcDirection((0.0, 0.0, 1.0)), laenge)
        run("geometry.assign_representation", f, product=e, representation=f.createIfcShapeRepresentation(koerper, "Body", "SweptSolid", [zug]))
        run("geometry.edit_object_placement", f, product=e, matrix=numpy.eye(4))

    for name, punkte in (("Dach Süd", [(0.0, 0.0), (4000.0, 4000.0), (4000.0, 4200.0), (0.0, 200.0)]), ("Dach Nord", [(8000.0, 0.0), (8000.0, 200.0), (4000.0, 4200.0), (4000.0, 4000.0)])):
        e = run("root.create_entity", f, ifc_class="IfcSlab", name=name, predefined_type="ROOF")
        run("spatial.assign_container", f, products=[e], relating_structure=dg)
        koerper_an(e, punkte, 10000.0)
        if name == "Dach Nord":
            o = run("root.create_entity", f, ifc_class="IfcOpeningElement", name="Dachfenster")
            koerper_an(o, [(5000.0, 0.0), (6000.0, 0.0), (6000.0, 5000.0), (5000.0, 5000.0)], 1000.0)
            run("feature.add_feature", f, feature=o, element=e)
    for x, y, laenge, gedreht in ((0.5, 0.5, 9.0, False), (0.5, 7.2, 9.0, False), (0.8, 0.5, 7.0, True), (9.5, 0.5, 7.0, True)) if umriss else ():
        w = run("root.create_entity", f, ifc_class="IfcWall", name="Umriss")
        run("spatial.assign_container", f, products=[w], relating_structure=dg)
        run("geometry.assign_representation", f, product=w, representation=run("geometry.add_wall_representation", f, context=koerper, length=laenge, height=0.5, thickness=0.3))
        lage = numpy.eye(4)
        if gedreht:
            lage[:2, :2] = ((0.0, -1.0), (1.0, 0.0))
        lage[:2, 3] = (x, y)
        run("geometry.edit_object_placement", f, product=w, matrix=lage)
        run("pset.edit_pset", f, pset=run("pset.add_pset", f, product=w, name="Pset_WallCommon"), properties={"IsExternal": True})
    f.write(pfad)


def dach_pruefen() -> None:
    """Die Dachfläche ohne Mengenangabe wird in der Neigung gemessen."""
    with tempfile.TemporaryDirectory() as ordner:
        pfad = os.path.join(ordner, "dach.ifc")
        dachdatei(pfad)
        teile = {b["name"]: b for b in dienst.auswerten(pfad)["bauteile"]}
    sued, nord = teile["Dach Süd"], teile["Dach Nord"]
    assert sued["art"] == "dach" and abs(sued["menge"] - 40 * 2 ** 0.5) < 0.02 and abs(nord["menge"] - 39 * 2 ** 0.5) < 0.02, teile
    assert "ohne_ueberstand" not in sued, "die Wände umschließen nichts – ohne Umriss des Hauses kein Überstand"
    # vier Wände umschließen 9 × 7 m, das Dach steht ringsum 50 cm über: gedämmt wird je Seite 9 × 3,5 × √2, gedeckt die ganze Fläche
    with tempfile.TemporaryDirectory() as ordner:
        pfad = os.path.join(ordner, "dach.ifc")
        dachdatei(pfad, umriss=True)
        mit = {b["name"]: b for b in dienst.auswerten(pfad)["bauteile"]}
    assert abs(mit["Dach Süd"]["menge"] - 40 * 2 ** 0.5) < 0.02 and abs(mit["Dach Süd"]["ohne_ueberstand"] - 9 * 3.5 * 2 ** 0.5) < 0.05, mit["Dach Süd"]
    assert [teile["Außenwände Dachgeschoss"][x] for x in ("art", "menge")] == ["aussenwand", 32.0], teile


def ebenen_pruefen() -> None:
    """Die Ebene kommt aus dem Namen, wo er sie eindeutig nennt (24.12.2026: eine Datei nur mit dem „2. OG“ galt als Erdgeschoss)."""
    aus = [dienst._ebene_aus_name(n) for n in ("EG", "Erdgeschoß", "2. OG", "OG 1", "3.Obergeschoss", "KG", "Keller", "2. UG", "1. Kellergeschoss", "Obergeschoss", "DG", "Ebene 3", "0. OG", "", None)]
    assert aus == [0, 0, 2, 1, 3, -1, -1, -2, -1, None, None, None, None, None, None], aus
    assert dienst._ebenen([(None, "2. OG")], 0) == [2]                                             # nur dieses Geschoss in der Datei
    assert dienst._ebenen([(None, "KG"), (None, "EG"), (None, "OG"), (None, "DG")], 0) == [-1, 0, 1, 2]   # die übrigen zählen mit
    assert dienst._ebenen([(None, "EG"), (None, "2. OG")], 0) == [0, 2]                            # ein Geschoss dazwischen fehlt
    assert dienst._ebenen([("Ebene A", "x"), ("Ebene B", "y")], 0) == [0, 1]                       # keine Aussage im Namen: nächst ±0,00 wie bisher
    assert dienst._ebenen([(None, "1. OG"), (None, "EG"), (None, "Dach")], 1) == [-1, 0, 1]        # Namen widersprechen der Höhenlage: wie bisher


def brutto_pruefen() -> None:
    """Nennt die Datei nur die Bruttofläche einer Wand (GrossSideArea), gehen die Öffnungen ab: 10 × 2,75 = 27,5 m², Öffnung 1,20 × 1,50 m → 25,7 m²."""
    f = run("project.create_file", version="IFC4")
    projekt = run("root.create_entity", f, ifc_class="IfcProject", name="Brutto")
    run("unit.assign_unit", f)
    koerper = run("context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=run("context.add_context", f, context_type="Model"))
    haus = run("root.create_entity", f, ifc_class="IfcBuilding", name="Haus")
    run("aggregate.assign_object", f, products=[haus], relating_object=projekt)
    eg = run("root.create_entity", f, ifc_class="IfcBuildingStorey", name="EG")
    run("aggregate.assign_object", f, products=[eg], relating_object=haus)
    w = run("root.create_entity", f, ifc_class="IfcWall", name="Wand")
    run("spatial.assign_container", f, products=[w], relating_structure=eg)
    o = run("root.create_entity", f, ifc_class="IfcOpeningElement", name="Öffnung")
    for e, laenge, hoehe, dicke, wo in ((w, 10.0, 2.75, 0.3, (0.0, 0.0, 0.0)), (o, 1.2, 1.5, 0.5, (2.0, -0.1, 0.9))):
        run("geometry.assign_representation", f, product=e, representation=run("geometry.add_wall_representation", f, context=koerper, length=laenge, height=hoehe, thickness=dicke))
        lage = numpy.eye(4); lage[:3, 3] = wo
        run("geometry.edit_object_placement", f, product=e, matrix=lage)
    run("feature.add_feature", f, feature=o, element=w)
    q = run("pset.add_qto", f, product=w, name="Qto_WallBaseQuantities")
    run("pset.edit_qto", f, qto=q, properties={"GrossSideArea": 27.5})
    with tempfile.TemporaryDirectory() as d:
        pfad = f"{d}/brutto.ifc"; f.write(pfad)
        assert dienst.auswerten(pfad)["bauteile"][0]["menge"] == 25.7, dienst.auswerten(pfad)["bauteile"][0]
        run("pset.edit_qto", f, qto=q, properties={"NetSideArea": 25.0}); f.write(pfad)
        assert dienst.auswerten(pfad)["bauteile"][0]["menge"] == 25.0, "die Nettofläche der Datei geht vor"


def main() -> None:
    brutto_pruefen()
    ebenen_pruefen()
    dach_pruefen()
    with tempfile.TemporaryDirectory() as ordner:
        pfad = f"{ordner}/test.ifc"
        testdatei(pfad)
        if len(sys.argv) > 1:   # Testdatei(en) für andere Prüfungen ablegen
            testdatei(f"{sys.argv[1]}/haus.ifc")
            testdatei(f"{sys.argv[1]}/haus-neuer-stand.ifc", og_wand_laenge=7.5, mit_tuer=False)
            testdatei(f"{sys.argv[1]}/haus-allplan.ifc", schichten_aw=(("331.02.004", 405.0),))   # Code des Bauteil-Baukastens als Material, wie im Allplan-Katalog
            testdatei(f"{sys.argv[1]}/haus-schichten.ifc", schichten_aw=(("Außenputz", 20.0), ("Mauerwerk KS", 240.0), ("Innenputz", 15.0)))
            raumdatei(f"{sys.argv[1]}/raeume.ifc")
            dachdatei(f"{sys.argv[1]}/dachhaus.ifc")
            raumdatei(f"{sys.argv[1]}/raeume-teil.ifc", mit_raum=True)
        c = TestClient(dienst.app)
        assert c.post("/auswerten", content=open(pfad, "rb").read()).status_code == 403
        r = c.post("/auswerten", content=open(pfad, "rb").read(), headers={"X-Schluessel": "test"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["schema"] == "IFC4" and [g["name"] for g in d["gebaeude"]] == ["Wohnhaus"]
        assert [(g["name"], g["ebene"], g["hoehe"]) for g in d["geschosse"]] == [("EG", 0, 2.85), ("OG", 1, None)], d["geschosse"]
        assert d["geschosse"][0]["gebaeude"] == d["gebaeude"][0]["kennung"]
        assert [(x["nummer"], x["name"], x["flaeche"]) for x in d["raeume"]] == [("0.01", "Wohnen", 28.4)], d["raeume"]
        b = {x["name"]: x for x in d["bauteile"]}
        assert set(b) == {"Außenwand Nord", "Innenwand Flur", "Außenwand OG", "Decke über EG", "Fenster 1,26 x 1,38", "Haustür"}, set(b)
        aw = b["Außenwand Nord"]
        assert (aw["art"], aw["lage"], aw["menge"], aw["einheit"]) == ("aussenwand", "aussen", 22.0, "m2"), aw
        assert aw["schichten"] == [{"material": "Außenputz", "dicke": 2.0}, {"material": "Mauerwerk", "dicke": 36.5}, {"material": "Innenputz", "dicke": 1.5}], aw["schichten"]
        assert b["Fenster 1,26 x 1,38"]["wand"] == aw["kennung"] and b["Haustür"]["wand"] is None, "das Fenster kennt seine Wand"
        assert (aw["tragend"], b["Innenwand Flur"]["tragend"]) == (True, None)
        assert aw["geschoss"] == d["geschosse"][0]["kennung"]
        iw = b["Innenwand Flur"]
        assert iw["art"] == "innenwand" and abs(iw["menge"] - 11.0) < 0.2, iw     # 4,00 m × 2,75 m aus der Geometrie
        assert d["flaechen_aus_geometrie"] == 2
        assert (b["Decke über EG"]["art"], b["Decke über EG"]["menge"]) == ("decke", 96.5)
        assert (b["Fenster 1,26 x 1,38"]["art"], b["Fenster 1,26 x 1,38"]["abmessung"], b["Fenster 1,26 x 1,38"]["menge"]) == ("fenster", "1,26 × 1,38 m", 1)
        assert (b["Fenster 1,26 x 1,38"]["breite"], b["Fenster 1,26 x 1,38"]["hoehe"]) == (1.26, 1.38) and b["Außenwand Nord"]["breite"] is None, "Breite und Höhe auch als Zahlen"
        assert d["uebersprungen"] == {"IfcFurniture": 1}
        r = c.post("/auswerten", content=b"das ist keine IFC-Datei", headers={"X-Schluessel": "test"})
        assert r.status_code == 400 and "nicht als IFC lesen" in r.json()["fehler"]
        # 3D: Dreiecke je Bauteil mit Kennung, Art und Geschoss; Höhen der Geschosse in Metern
        with open(pfad, "rb") as datei:
            r = c.post("/netz", content=datei.read(), headers={"X-Schluessel": "test"})
        import gzip
        import json
        n = json.loads(gzip.decompress(r.content))
        arten = {e["t"] for e in n["elemente"]}
        assert "w" in arten, arten   # in der Testdatei haben nur die Wände Geometrie
        assert [g["ebene"] for g in n["geschosse"]] == [0.0, 2.85], n["geschosse"]
        assert all(e["g"] for e in n["elemente"] if e["t"] == "w") and all(len(e["v"]) % 3 == 0 and e["i"] for e in n["elemente"])
        assert not any(e["k"] == "" for e in n["elemente"])
        assert n["lage"] == {}, n["lage"]   # ohne Angaben im Plan
        assert len(n["raeume"]) == 1 and n["raeume"][0]["g"] and n["raeume"][0]["i"], n["raeume"]   # der Raum mit Geschoss und Fläche
        geo = f"{ordner}/geo.ifc"
        testdatei(geo, georeferenz=True)
        with open(geo, "rb") as datei:
            g = json.loads(gzip.decompress(c.post("/netz", content=datei.read(), headers={"X-Schluessel": "test"}).content))["lage"]
        assert g["nord"] == [1.0, 0.0] and g["karte"] == {"e": 362000.0, "n": 5702000.0, "h": 80.0, "a": 0.0, "b": 1.0, "s": 1.0}, g
        # Ohne Räume im Plan: Räume aus den Wänden (Nummer nach dem Geschoss, Fläche ermittelt), im 3D-Netz dieselben Flächen mit derselben Kennung
        rd = f"{ordner}/raeume.ifc"
        raumdatei(rd)
        with open(rd, "rb") as datei:
            inhalt = datei.read()
        d = c.post("/auswerten", content=inhalt, headers={"X-Schluessel": "test"}).json()
        R = sorted(d["raeume"], key=lambda x: x["punkt"][0])
        assert [(x["nummer"], x["name"]) for x in R] == [("EG.01", "Raum"), ("EG.02", "Raum")] or [(x["nummer"], x["name"]) for x in R] == [("EG.02", "Raum"), ("EG.01", "Raum")], R
        assert abs(R[0]["flaeche"] - 11.88) < 0.3 and abs(R[1]["flaeche"] - 11.44) < 0.3 and R[0]["hoehe"] == 2.6, R
        assert abs(R[0]["umfang"] - 14.2) < 0.3, R   # 2 × (2,70 + 4,40)
        F = {x["name"]: x for x in d["bauteile"]}
        assert F["Fenster Süd"]["bruestung"] == 0.9 and F["Fenster Süd"]["raum"] == R[0]["kennung"], F["Fenster Süd"]
        assert F["Tür Flur"]["raum"] in {x["kennung"] for x in R} and "bruestung" not in F["Tür Flur"], F["Tür Flur"]
        assert all(x["kennung"].startswith("ermittelt:") and x["geschoss"] == d["geschosse"][0]["kennung"] for x in R), R
        n = json.loads(gzip.decompress(c.post("/netz", content=inhalt, headers={"X-Schluessel": "test"}).content))
        assert sorted(x["k"] for x in n["flaechen"]) == sorted(x["kennung"] for x in R), (n["flaechen"], R)
        assert all(len(x["u"]) >= 4 and x["g"] for x in n["flaechen"]), n["flaechen"]
        print("IFC-Dienst: alle Prüfungen bestanden")


if __name__ == "__main__":
    main()
