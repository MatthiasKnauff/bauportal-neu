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
import ganzhaus  # noqa: E402

run = ifcopenshell.api.run


def testdatei(pfad: str, og_wand_laenge: float = 6.0, mit_tuer: bool = True, georeferenz: bool = False, schichten_aw=(("Außenputz", 20.0), ("Mauerwerk", 365.0), ("Innenputz", 15.0)), version: str = "IFC4") -> None:
    f = ifcopenshell.api.run("project.create_file", version=version)
    if version == "IFC2X3":   # das ältere Format verlangt, wer die Datei geschrieben hat
        import ifcopenshell.api.owner.settings as besitzer
        wer = f.create_entity("IfcPersonAndOrganization", f.create_entity("IfcPerson", FamilyName="CAD"), f.create_entity("IfcOrganization", Name="CAD"))
        womit = f.create_entity("IfcApplication", wer.TheOrganization, "1", "CAD", "CAD")
        besitzer.get_user, besitzer.get_application = (lambda _: wer), (lambda _: womit)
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
    bauteil("IfcFurniture" if version == "IFC4" else "IfcFurnishingElement", "Sofa", "EG")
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


def dachdatei(pfad: str, umriss: bool = False, schichten=()) -> None:
    """Ein Haus mit Erdgeschoss und ausgebautem Dachgeschoss: je Geschoss eine Außenwand (90 und 32 m² als Mengenangabe) und ein Dach aus zwei Dachflächen ohne Mengenangabe, 10 m lang, je 4 m Grundmaß, 45° geneigt (lotrecht geschnitten): Es zählt die Fläche in
    der Neigung, 10 × 4 × √2 = 56,57 m² je Seite – nicht die 40 m² von oben. Eine Öffnung von 1 × 1 m Grundmaß geht mit 1,41 m² ab. `umriss`: dazu vier Außenwände, die
    9 × 7 m umschließen – das Dach steht ringsum 50 cm über. `schichten`: der Aufbau beider Dachflächen (Material, Dicke in mm)."""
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
        if schichten:
            folge = run("material.add_material_set", f, name="Dach", set_type="IfcMaterialLayerSet")
            for material, dicke in schichten:
                run("material.edit_layer", f, layer=run("material.add_layer", f, layer_set=folge, material=run("material.add_material", f, name=material)), attributes={"LayerThickness": dicke})
            run("material.assign_material", f, products=[e], type="IfcMaterialLayerSet", material=folge)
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


def haus_pruefen() -> None:
    """Ein ganzes Haus (ganzhaus.py): Je Geschoss steht, was seine Außenwände umschließen, je Dachfläche ihre Neigung und wohin sie fällt; Räume ohne Mengen in der Datei
    bekommen Umfang und Höhe aus ihrem Körper."""
    with tempfile.TemporaryDirectory() as ordner:
        pfad = os.path.join(ordner, "ganzhaus.ifc")
        ganzhaus.schreiben(pfad)
        d = dienst.auswerten(pfad)
    assert [(g["name"], g["ebene"], g["flaeche"]) for g in d["geschosse"]] == [("KG", -1, 89.25), ("EG", 0, 89.25), ("OG", 1, 89.25), ("DG", 2, None)], d["geschosse"]
    dach = sorted((b["name"], b["neigung"], b["richtung"]) for b in d["bauteile"] if b["art"] == "dach")
    assert dach == [("Dachfläche Nord", 35.0, 90.0), ("Dachfläche Süd", 35.0, 270.0)], dach
    kueche = next(x for x in d["raeume"] if x["nummer"] == "0.03")
    assert (kueche["flaeche"], kueche["umfang"], kueche["hoehe"]) == (11.09, 13.37, 2.6), kueche   # 3,055 × 3,63 m, 2,60 m hoch
    assert not [x for x in d["raeume"] if x["geschoss"] == d["geschosse"][3]["kennung"]], "unter dem Dach zeigt der Plan keine Räume"
    # zwei Häuser in einer Datei: Jedes zählt seine Geschosse für sich, auch bei gleichen Namen und Höhen (27.12.2026)
    with tempfile.TemporaryDirectory() as ordner:
        pfad = os.path.join(ordner, "hof.ifc")
        ganzhaus.schreiben(pfad, hof=True)
        d = dienst.auswerten(pfad)
    haeuser = {g["kennung"]: g["name"] for g in d["gebaeude"]}
    assert [(haeuser[g["gebaeude"]], g["name"], g["ebene"], g["hoehe"], g["flaeche"]) for g in d["geschosse"]] == [
        ("Wohnhaus Musterweg 7", "KG", -1, 2.5, 89.25), ("Wohnhaus Musterweg 7", "EG", 0, 2.95, 89.25), ("Wohnhaus Musterweg 7", "OG", 1, 2.95, 89.25), ("Wohnhaus Musterweg 7", "DG", 2, None, None),
        ("Hinterhaus", "EG", 0, 2.95, 48.0), ("Hinterhaus", "OG", 1, None, 48.0)], d["geschosse"]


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


def ausgabe_pruefen() -> None:
    """Das Gebäudemodell als IFC ausgeben: als neue Datei und in den Plan geschrieben – beides liest derselbe Dienst wieder ein."""
    import gzip
    import json
    import uuid

    import ifcopenshell.util.element as el
    import ifcopenshell.validate

    client, kopf = TestClient(dienst.app), {"x-schluessel": "test"}

    def holen(modell: dict, **dateien) -> bytes:
        r = client.post("/ausgeben", headers=kopf, data={"schichten": "true"}, files={"modell": ("m.json", json.dumps(modell).encode()), **{k: (k, gzip.compress(v)) for k, v in dateien.items()}})
        assert r.status_code == 200, r.text
        return r.content

    def oeffnen(inhalt: bytes):
        with tempfile.NamedTemporaryFile(suffix=".ifc") as t:
            t.write(inhalt)
            t.flush()
            f = ifcopenshell.open(t.name)
            protokoll = ifcopenshell.validate.json_logger()
            ifcopenshell.validate.validate(f, protokoll)
            fehler = [x["message"] for x in protokoll.statements]
            return f, fehler, dienst.auswerten(t.name), dienst.netz(t.name)
    u = lambda: str(uuid.uuid4())  # noqa: E731
    leer = {"laenge": None, "hoehe": None, "dicke": None, "flaeche": None, "volumen": None, "uwert": None, "lage": "", "tragend": "", "vorlage": "", "kostengruppe": "", "schichten": [], "schichtenAusDatei": False, "mengeAusDatei": False, "herkunft": {}, "aufbau": "", "nameSetzen": True, "status": "NEW", "zustand": "neu", "einheit": "m2", "kennung": "gw:x"}
    haus, eg, raum = u(), u(), u()
    schicht = lambda m, d, st="NEW": {"material": m, "dicke": d, "lambda": 0.035, "status": st}  # noqa: E731
    modell = {"projekt": {"name": "A514 Lindenweg"}, "zustand": "ziel", "gebaeude": [{"id": haus, "kennung": "", "name": "Einfamilienhaus"}], "geschosse": [{"id": eg, "kennung": "gw:geschoss:0", "name": "Erdgeschoss", "gebaeude": haus, "unten": 0.0, "hoehe": 2.9}],
              "wohnungen": [{"id": u(), "name": "Wohnung 1", "raeume": [raum]}],
              "raeume": [{"id": raum, "kennung": "", "nummer": "0.01", "name": "Bad", "nameSetzen": True, "nutzung": "Bad", "geschoss": eg, "status": "NEW", "flaeche": 8.5, "hoehe": 2.5, "umfang": 12.0, "volumen": None, "herkunft": {"Fläche in m²": "A – gemessen oder dokumentiert · Aufmaß"},
                          "flaechen": [{"teil": "boden", "titel": "Boden", "aufbau": "Fliese auf Estrich", "status": "NEW", "flaeche": 8.5, "schichten": [schicht("Fliese", 1.0), schicht("Estrich", 6.0)], "herkunft": {}}]}],
              "bauteile": [{**leer, "id": u(), "name": "Außenwand Erdgeschoss", "art": "aussenwand", "artTitel": "Außenwand", "lage": "aussen", "tragend": "ja", "geschoss": eg, "menge": 101.4, "uwert": 0.2, "aufbau": "KS mit WDVS", "schichten": [schicht("Kalksandstein", 17.5), schicht("Mineralwolle", 16.0)],
                            "herkunft": {"Menge": "C – aus Regeln und Typologien abgeleitet · IWU"}, "form": {"art": "ring", "x": 12.0, "y": 8.0, "z": 0.0, "h": 2.7, "d": 0.335}},
                           {**leer, "id": u(), "name": "Decke", "art": "decke", "artTitel": "Decke", "geschoss": eg, "menge": 96.0, "form": {"art": "decke", "x": 12.0, "y": 8.0, "z": 2.9, "h": 0, "d": 0.2}},
                           {**leer, "id": u(), "name": "Dach", "art": "dach", "artTitel": "Dach", "geschoss": eg, "menge": 125.0, "form": {"art": "dach", "x": 12.0, "y": 8.0, "z": 2.9, "h": 0, "d": 0.25, "first": 3.3}},
                           *({**leer, "id": u(), "name": f"Anbau {wo}", "art": "aussenwand", "artTitel": "Außenwand", "lage": "aussen", "geschoss": eg, "menge": 30.0, "form": {"art": "ring", "x": 6.0, "y": 4.0, "z": 0.0, "h": 2.7, "d": 0.3, "dx": 1.0, "dy": dy, "offen": wo}} for wo, dy in (("vorn", 6.0), ("hinten", -6.0))),
                           *({**leer, "id": u(), "name": f"Giebel {h}", "art": "aussenwand", "artTitel": "Außenwand", "lage": "aussen", "geschoss": eg, "menge": 40.0, "form": {"art": "ring", "x": 12.0, "y": 8.0, "z": 2.9, "h": h, "d": 0.3, "first": 4.0}} for h in (1.0, 0.0)),
                           {**leer, "id": u(), "name": "Wärmepumpe", "art": "heizung", "artTitel": "Heizung", "geschoss": "", "menge": 1, "einheit": "stk"}]}
    modell["leistungen"] = [{"an": "bauteil", "id": modell["bauteile"][0]["id"], "name": "WDVS", "text": "101,4 m² · Herstellen · KG 335"}, {"an": "bauteil", "id": modell["bauteile"][0]["id"], "name": "WDVS", "text": "3 m²"},
                            {"an": "raum", "id": raum, "name": "Fliesen ab", "text": "8,5 m²"}, {"an": "gebaeude", "id": haus, "name": "Gerüst", "text": "120 m²"}]
    f, fehler, d, n = oeffnen(holen(modell))
    assert not fehler, fehler[:5]
    assert f.schema == "IFC4" and [(g["name"], g["ebene"]) for g in d["geschosse"]] == [("Erdgeschoss", 0)] and [(r["nummer"], r["name"], r["flaeche"], r["umfang"]) for r in d["raeume"]] == [("0.01", "Bad", 8.5, 12.0)], d
    w = next(b for b in d["bauteile"] if b["art"] == "aussenwand")
    assert w["menge"] == 101.4 and w["lage"] == "aussen" and w["tragend"] is True and w["schichten"] == [{"material": "Kalksandstein", "dicke": 17.5}, {"material": "Mineralwolle", "dicke": 16.0}], w
    assert sorted((b["art"], b["menge"]) for b in d["bauteile"]) == [("aussenwand", 30.0), ("aussenwand", 30.0), ("aussenwand", 40.0), ("aussenwand", 40.0), ("aussenwand", 101.4), ("dach", 125.0), ("decke", 96.0)] and "IfcBuildingElementPart" not in d["uebersprungen"], (d["bauteile"], d["uebersprungen"])
    wand = f.by_type("IfcWall")[0]
    ps, teile = el.get_psets(wand), el.get_parts(wand)
    assert ps["Pset_WallCommon"]["Status"] == ["NEW"] and ps["Bauportal"]["Aufbau"] == "KS mit WDVS" and ps["Bauportal_Herkunft"]["Menge"].startswith("C – ") and ps["Bauportal"]["Körper"].startswith("angenommen"), ps
    leistungen = lambda e: {k: w for k, w in el.get_psets(e, should_inherit=False).get("Bauportal_Leistungen", {}).items() if k != "id"}  # noqa: E731
    assert leistungen(wand) == {"WDVS": "101,4 m² · Herstellen · KG 335", "WDVS (2)": "3 m²"} and leistungen(f.by_type("IfcSpace")[0]) == {"Fliesen ab": "8,5 m²"} and leistungen(f.by_type("IfcBuilding")[0]) == {"Gerüst": "120 m²"}, leistungen(wand)
    assert [(t.Name, el.get_material(t).Name, round(el.get_psets(t)["Qto_BuildingElementPartBaseQuantities"]["NetVolume"], 3)) for t in teile] == [("Kalksandstein", "Kalksandstein", 17.745), ("Mineralwolle", "Mineralwolle", 16.224)], teile
    assert [c.Name for c in f.by_type("IfcCovering")] == ["Boden · Fliese auf Estrich"] and f.by_type("IfcRelCoversSpaces")[0].RelatingSpace.Name == "0.01" and len(f.by_type("IfcZone")) == 1
    # ein Anbau: drei Wände neben dem Haus, zu ihm hin offen
    k = {e.Name: e.GlobalId for e in f.by_type("IfcWall")}
    for name, y0, y1 in (("Anbau vorn", 400, 800), ("Anbau hinten", -800, -400)):
        v = next(e["v"] for e in n["elemente"] if e["k"] == k[name])
        assert (min(v[0::3]), max(v[0::3]), min(v[1::3]), max(v[1::3])) == (-200, 400, y0, y1), (name, v)
        am_haus = [x for x, y in zip(v[0::3], v[1::3]) if y == (y0 if name == "Anbau vorn" else y1)]
        assert am_haus and all(x <= -170 or x >= 370 for x in am_haus), (name, "dort ist keine Wand, nur die Enden der beiden anderen", am_haus)
    v = next(e["v"] for e in n["elemente"] if e["k"] == k["Außenwand Erdgeschoss"])
    assert (min(v[2::3]), max(v[2::3])) == (0, 270), v
    # ein Dachgeschoss im Dach: die Giebel bis zum First, dazwischen der Drempel (oder keiner)
    for h in (1.0, 0.0):
        v = next(e["v"] for e in n["elemente"] if e["k"] == k[f"Giebel {h}"])
        assert (min(v[0::3]), max(v[0::3]), min(v[1::3]), max(v[1::3]), min(v[2::3]), max(v[2::3])) == (-600, 600, -400, 400, 290, 290 + h * 100 + 400), (h, v)
        spitze = {(x, y) for x, y, z in zip(v[0::3], v[1::3], v[2::3]) if z == max(v[2::3])}
        assert spitze == {(-600, 0), (-570, 0), (570, 0), (600, 0)}, spitze
    lage = {e["t"]: (min(e["v"][2::3]), max(e["v"][2::3])) for e in n["elemente"] if e["v"]}
    assert lage["s"] == (270, 290) and lage["r"][0] == 290 and lage["r"][1] > 620, lage
    assert holen(modell)[:20] and {e.GlobalId for e in oeffnen(holen(modell))[0].by_type("IfcElement")} == {e.GlobalId for e in f.by_type("IfcElement")}   # dieselben Kennungen bei jeder Ausgabe

    # in den Plan geschrieben: Die Datei bleibt, wie sie ist, und bekommt Zustand, Aufbau und Herkunft dazu
    for version in ("IFC4", "IFC2X3"):
        with tempfile.TemporaryDirectory() as ordner:
            pfad = os.path.join(ordner, "plan.ifc")
            testdatei(pfad, version=version)   # viele Büros geben noch das ältere Format aus
            q = ifcopenshell.open(pfad)   # Allplan schreibt den Zustand zusätzlich als Text an jede Schicht – hier teilen sich zwei Wände denselben Satz
            schicht_attribute = q.create_entity("IfcComplexProperty", Name="Object Layer Attributes #1", UsageName="Allplan", HasProperties=[q.create_entity("IfcPropertySingleValue", Name="Status", NominalValue=q.create_entity("IfcText", "Neubau"))])
            satz = q.create_entity("IfcPropertySet", GlobalId=ifcopenshell.guid.new(), OwnerHistory=next(iter(q.by_type("IfcOwnerHistory")), None), Name="AllplanAttributes", HasProperties=[schicht_attribute])
            q.create_entity("IfcRelDefinesByProperties", GlobalId=ifcopenshell.guid.new(), OwnerHistory=satz.OwnerHistory, RelatedObjects=[e for e in q.by_type("IfcWall") if e.Name in ("Innenwand Flur", "Außenwand OG")], RelatingPropertyDefinition=satz)
            q.write(pfad)
            with open(pfad, "rb") as dat:
                plan = dat.read()
            vor = dienst.auswerten(pfad)
            netzdaten = json.dumps(dienst.netz(pfad)).encode()
            b = {x["name"]: x for x in vor["bauteile"]}
            g = {x["name"]: x for x in vor["geschosse"]}
            eg = u()
            aw, iw, fe = u(), u(), u()
            m2 = {**modell, "geschosse": [{"id": eg, "kennung": g["EG"]["kennung"], "name": "EG", "gebaeude": haus, "unten": 0.0, "hoehe": 2.85}], "wohnungen": [],
                  "raeume": [{**modell["raeume"][0], "kennung": vor["raeume"][0]["kennung"], "nummer": "0.01", "name": "Wohnzimmer", "geschoss": eg, "status": "EXISTING", "flaeche": 28.4}],
                  "bauteile": [{**leer, "id": aw, "kennung": b["Außenwand Nord"]["kennung"], "name": "Außenwand Nord", "nameSetzen": False, "art": "aussenwand", "artTitel": "Außenwand", "lage": "aussen", "geschoss": eg, "menge": 22.0, "mengeAusDatei": True, "status": "EXISTING", "zustand": "bleibt, neuer Aufbau", "aufbau": "WDVS auf Bestand",
                                "schichten": [schicht("WDVS", 16.0), schicht("Mauerwerk", 36.5, "EXISTING")]},
                               {**leer, "id": iw, "kennung": b["Innenwand Flur"]["kennung"], "name": "Innenwand Flur", "nameSetzen": False, "art": "innenwand", "artTitel": "Innenwand", "geschoss": eg, "menge": 11.0, "status": "DEMOLISH", "zustand": "entfällt"},
                               {**leer, "id": fe, "kennung": b["Fenster 1,26 x 1,38"]["kennung"], "name": "Fenster", "nameSetzen": False, "art": "fenster", "artTitel": "Fenster", "geschoss": eg, "menge": 1, "einheit": "stk", "status": "DEMOLISH", "zustand": "entfällt"},
                               {**leer, "id": u(), "statt": fe, "name": "Fenster neu", "art": "fenster", "artTitel": "Fenster", "geschoss": eg, "menge": 1, "einheit": "stk", "laenge": 1.26, "hoehe": 1.38, "uwert": 0.9}]}
            m2["leistungen"] = [{"an": "bauteil", "id": aw, "name": "WDVS", "text": "22 m²"}]
            f, fehler, d, n = oeffnen(holen(m2, plan=plan, netz=netzdaten))
            assert fehler == oeffnen(plan)[1] and f.schema == version, (version, fehler[:5])   # nichts Ungültiges dazu
            nach = {x["kennung"]: x for x in d["bauteile"]}
            assert set(x["kennung"] for x in vor["bauteile"]) < set(nach) and len(nach) == len(vor["bauteile"]) + 1, (version, "der Plan bleibt vollständig, das neue Fenster kommt dazu")
            w = nach[b["Außenwand Nord"]["kennung"]]
            assert w["schichten"] == [{"material": "WDVS", "dicke": 16.0}, {"material": "Mauerwerk", "dicke": 36.5}] and w["menge"] == 22.0, w
            assert nach[b["Außenwand OG"]["kennung"]] == b["Außenwand OG"], "was das Bauportal nicht nennt, bleibt unberührt"
            stand = {e.Name: el.get_psets(e)[satz]["Status"] for kl, satz in (("IfcWall", "Pset_WallCommon"), ("IfcWindow", "Pset_WindowCommon")) for e in f.by_type(kl) if "Status" in el.get_psets(e).get(satz, {})}
            assert stand == {"Außenwand Nord": ["EXISTING"], "Innenwand Flur": ["DEMOLISH"], "Fenster 1,26 x 1,38": ["DEMOLISH"], "Fenster neu": ["NEW"]}, stand
            allplan = {e.Name: el.get_psets(e)["AllplanAttributes"]["Object Layer Attributes #1"]["properties"]["Status"] for e in f.by_type("IfcWall") if "AllplanAttributes" in el.get_psets(e)}
            assert allplan == {"Innenwand Flur": "Abbruch", "Außenwand OG": "Neubau"}, (allplan, "die Attribute von Allplan ziehen mit, die andere Wand bleibt unberührt")
            schicht_teile = sorted((el.get_psets(t)["Bauportal"]["Schicht"], t.Name, el.get_psets(t)["Bauportal"]["Zustand"]) for t in el.get_parts(f.by_guid(w["kennung"])))
            assert schicht_teile == [(1, "WDVS", "neu"), (2, "Mauerwerk", "Bestand")], schicht_teile
            assert next(r for r in d["raeume"])["name"] == "Wohnzimmer" and next(r for r in d["raeume"])["flaeche"] == 28.4, d["raeume"]
            assert len(n["elemente"]) == len(json.loads(netzdaten)["elemente"]) + (1 if any(x["k"] == b["Fenster 1,26 x 1,38"]["kennung"] for x in json.loads(netzdaten)["elemente"]) else 0), "die Körper des Plans sind alle da"
            zweimal, fehler, d2, _ = oeffnen(holen(m2, plan=holen(m2, plan=plan, netz=netzdaten), netz=netzdaten))
            assert fehler == oeffnen(plan)[1] and len(zweimal.by_type("IfcBuildingElementPart")) == len(f.by_type("IfcBuildingElementPart")) and len(d2["bauteile"]) == len(d["bauteile"]), (version, "noch einmal ausgegeben: nichts doppelt")
            assert [{k: w for k, w in el.get_psets(e)["Bauportal_Leistungen"].items() if k != "id"} for e in zweimal.by_type("IfcWall") if "Bauportal_Leistungen" in el.get_psets(e)] == [{"WDVS": "22 m²"}] and len([x for x in zweimal.by_type("IfcPropertySet") if x.Name == "Bauportal_Leistungen"]) == 1, "die Leistungen einmal"
            ohne = oeffnen(holen({**m2, "leistungen": []}, plan=holen(m2, plan=plan, netz=netzdaten), netz=netzdaten))[0]
            assert not [x for x in ohne.by_type("IfcPropertySet") if x.Name == "Bauportal_Leistungen"], "was entfallen ist, bleibt nicht in der Datei stehen"
    print("IFC ausgeben: in Ordnung")


def main() -> None:
    ausgabe_pruefen()
    brutto_pruefen()
    ebenen_pruefen()
    dach_pruefen()
    haus_pruefen()
    with tempfile.TemporaryDirectory() as ordner:
        pfad = f"{ordner}/test.ifc"
        testdatei(pfad)
        if len(sys.argv) > 1:   # Testdatei(en) für andere Prüfungen ablegen
            testdatei(f"{sys.argv[1]}/haus.ifc")
            testdatei(f"{sys.argv[1]}/haus-neuer-stand.ifc", og_wand_laenge=7.5, mit_tuer=False)
            testdatei(f"{sys.argv[1]}/haus-allplan.ifc", schichten_aw=(("331.02.004", 405.0),))   # Code des Bauteil-Baukastens als Material, wie im Allplan-Katalog
            testdatei(f"{sys.argv[1]}/haus-schichten.ifc", schichten_aw=(("Außenputz", 20.0), ("Mauerwerk KS", 240.0), ("Innenputz", 15.0)))
            raumdatei(f"{sys.argv[1]}/raeume.ifc")
            dachdatei(f"{sys.argv[1]}/dachhaus.ifc", schichten=(("Betondachstein", 50.0), ("Unterspannbahn", 1.0), ("Mineralwolle zwischen den Sparren", 120.0), ("Gipskarton", 12.5)))
            raumdatei(f"{sys.argv[1]}/raeume-teil.ifc", mit_raum=True)
            ganzhaus.schreiben(f"{sys.argv[1]}/ganzhaus.ifc", f"{sys.argv[1]}/ganzhaus-planung.ifc")
            ganzhaus.schreiben(f"{sys.argv[1]}/zweihaeuser.ifc", hof=True)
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
        # Ein Raum im Plan ohne Mengen: Fläche, Umfang und Höhe aus seinem Körper
        raumdatei(rd, mit_raum=True)
        with open(rd, "rb") as datei:
            k = next(x for x in c.post("/auswerten", content=datei.read(), headers={"X-Schluessel": "test"}).json()["raeume"] if x["name"] == "Küche")
        assert (k["flaeche"], k["umfang"], k["hoehe"]) == (11.88, 14.2, 2.5), k
        print("IFC-Dienst: alle Prüfungen bestanden")


if __name__ == "__main__":
    main()
