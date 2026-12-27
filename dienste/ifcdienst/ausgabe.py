"""Das Gebäudemodell als IFC ausgeben (Konzept: „Eine IFC-Schnittstelle für Import und Export“; Plan-Dokument, Phase 6).

Zwei Wege, eine Rechnung: Ist ein eingelesener Plan die Grundlage, bleibt die Datei, wie sie ist, und bekommt dazu, was das Bauportal weiß –
so geht sie zurück ins Zeichenprogramm. Ohne Plan entsteht eine neue Datei (IFC4) mit angenommenen Körpern. In beiden Fällen trägt jedes
Bauteil seinen Zustand (Neubau, Bestand, Abbruch), seinen Aufbau, seine Mengen und die Herkunft jedes Werts mit der Belegstufe A bis D.
Was dasteht, sagt das Bauportal (src/module/gebaeudemodell/ifcausgabe.ts); hier wird nur geschrieben.
"""
import gzip
import json
import uuid

import ifcopenshell
import ifcopenshell.api
import ifcopenshell.api.owner.settings as besitzer
import ifcopenshell.guid
import ifcopenshell.util.element as el
import ifcopenshell.util.representation as darstellung
import ifcopenshell.util.unit as einheit
import numpy as np

run = ifcopenshell.api.run
# Bauteilart des Gebäudemodells -> IFC-Klasse und Unterart
KLASSEN = {
    "aussenwand": ("IfcWall", None), "innenwand": ("IfcWall", None), "decke": ("IfcSlab", "FLOOR"), "dach": ("IfcSlab", "ROOF"), "bodenplatte": ("IfcSlab", "BASESLAB"),
    "fundament": ("IfcFooting", None), "fenster": ("IfcWindow", None), "tuer": ("IfcDoor", None), "stuetze": ("IfcColumn", None), "treppe": ("IfcStair", None),
    "bodenbelag": ("IfcCovering", "FLOORING"), "wandbekleidung": ("IfcCovering", "CLADDING"), "deckenbekleidung": ("IfcCovering", "CEILING"),
    "elektro": ("IfcFlowTerminal", None), "sanitaer": ("IfcFlowTerminal", None), "lueftung": ("IfcFlowTerminal", None), "heizung": ("IfcEnergyConversionDevice", None),
}
SONST = ("IfcBuildingElementProxy", None)
RAUMFLAECHE = {"boden": "FLOORING", "wand": "CLADDING", "wand_rest": "CLADDING", "decke": "CEILING"}
# Eigenschaftssatz der Norm je Klasse (Status, tragend, außen, U-Wert) und Mengensatz mit dem Namen der Fläche
NORMSATZ = {"IfcWall": "Pset_WallCommon", "IfcWallStandardCase": "Pset_WallCommon", "IfcCurtainWall": "Pset_CurtainWallCommon", "IfcSlab": "Pset_SlabCommon", "IfcRoof": "Pset_RoofCommon", "IfcFooting": "Pset_FootingCommon",
            "IfcWindow": "Pset_WindowCommon", "IfcDoor": "Pset_DoorCommon", "IfcColumn": "Pset_ColumnCommon", "IfcBeam": "Pset_BeamCommon", "IfcStair": "Pset_StairCommon", "IfcCovering": "Pset_CoveringCommon", "IfcBuildingElementProxy": "Pset_BuildingElementProxyCommon"}
MENGENSATZ = {"IfcWall": ("Qto_WallBaseQuantities", "NetSideArea"), "IfcSlab": ("Qto_SlabBaseQuantities", "NetArea"), "IfcRoof": ("Qto_RoofBaseQuantities", "NetArea"), "IfcWindow": ("Qto_WindowBaseQuantities", "Area"),
              "IfcDoor": ("Qto_DoorBaseQuantities", "Area"), "IfcCovering": ("Qto_CoveringBaseQuantities", "NetArea")}
ALLPLAN = {"NEW": "Neubau", "EXISTING": "Bestand", "DEMOLISH": "Abbruch"}
EIGEN, HERKUNFT, LEISTUNGEN = "Bauportal", "Bauportal_Herkunft", "Bauportal_Leistungen"
SCHICHTIG = ("IfcWall", "IfcCurtainWall", "IfcSlab", "IfcRoof", "IfcCovering", "IfcFooting")   # nur Flächen haben Schichten – ein Fenster oder eine Heizung hat Bestandteile


def _kennung(z: dict) -> str:
    """Die GlobalId: die aus dem Plan, sonst aus der Kennung des Bauportals gerechnet – bei jeder Ausgabe dieselbe."""
    return z["kennung"] if _ist_guid(z.get("kennung")) else ifcopenshell.guid.compress(uuid.UUID(z["id"]).hex)


def _ist_guid(k) -> bool:
    return isinstance(k, str) and len(k) == 22 and k[0] in "0123" and all(c.isalnum() or c in "_$" for c in k)


def _abgeleitet(z: dict, zusatz: str) -> str:
    return ifcopenshell.guid.compress(uuid.uuid5(uuid.UUID(z["id"]), zusatz).hex)


class Schreiber:
    def __init__(self, modell: dict, pfad: str | None, netz: dict | None, schichten_als_teile: bool):
        self.m, self.teile, self.netz = modell, schichten_als_teile, netz or {}
        self.aus_plan = pfad is not None
        self.f = ifcopenshell.open(pfad) if pfad else run("project.create_file", version="IFC4")
        self.alt = self.f.schema == "IFC2X3"
        self._besitzer()
        if not pfad:
            self._neue_datei()
        self.laenge = 1 / einheit.calculate_unit_scale(self.f)               # Meter -> Einheit der Datei
        self.flaeche = 1 / einheit.calculate_unit_scale(self.f, "AREAUNIT")
        self.volumen = 1 / einheit.calculate_unit_scale(self.f, "VOLUMEUNIT")
        self.koerper = self._kontext()
        if pfad:
            self._eigene_teile_weg()
        self.nach_guid = {e.GlobalId: e for e in self.f.by_type("IfcRoot")} if pfad else {}
        self.stoffe: dict[str, object] = {}
        self.netzteile = {e["k"]: e for e in self.netz.get("elemente", [])}
        self.netzraeume = {e["k"]: e for e in self.netz.get("raeume", [])}
        self.netzflaechen = {e["k"]: e for e in self.netz.get("flaechen", [])}
        self.bauteil: dict[str, object] = {}

    # ---- Datei ----
    def _besitzer(self) -> None:
        """IFC2x3 verlangt an jedem Eintrag, wer ihn geschrieben hat."""
        f = self.f

        def person(datei):
            p = datei.by_type("IfcPersonAndOrganization")
            if p:
                return p[0]
            wer, buero = datei.create_entity("IfcPerson", FamilyName="Bauportal"), datei.create_entity("IfcOrganization", Name="Bauportal")
            return datei.create_entity("IfcPersonAndOrganization", ThePerson=wer, TheOrganization=buero)

        def programm(datei):
            da = [a for a in datei.by_type("IfcApplication") if a.ApplicationIdentifier == "Bauportal"]
            return da[0] if da else datei.create_entity("IfcApplication", ApplicationDeveloper=person(datei).TheOrganization, Version="1", ApplicationFullName="Bauportal", ApplicationIdentifier="Bauportal")
        besitzer.get_user = person if f.schema == "IFC2X3" else (lambda datei: None)
        besitzer.get_application = programm if f.schema == "IFC2X3" else (lambda datei: None)

    def _neue_datei(self) -> None:
        f = self.f
        projekt = run("root.create_entity", f, ifc_class="IfcProject", name=self.m["projekt"]["name"] or "Projekt")
        meter = run("unit.add_si_unit", f, unit_type="LENGTHUNIT")
        run("unit.assign_unit", f, units=[meter, run("unit.add_si_unit", f, unit_type="AREAUNIT"), run("unit.add_si_unit", f, unit_type="VOLUMEUNIT")])
        modell = run("context.add_context", f, context_type="Model")
        run("context.add_context", f, context_type="Model", context_identifier="Body", target_view="MODEL_VIEW", parent=modell)
        self.grundstueck = run("root.create_entity", f, ifc_class="IfcSite", name="Grundstück")
        run("aggregate.assign_object", f, products=[self.grundstueck], relating_object=projekt)

    def _eigene_teile_weg(self) -> None:
        """Eine Datei, die das Bauportal schon einmal ausgegeben hat: Schichten, Raumflächen und Leistungen von damals gehen, sie entstehen neu."""
        for satz in [x for x in self.f.by_type("IfcPropertySet") if x.Name == LEISTUNGEN]:
            for rel in [x for x in self.f.get_inverse(satz) if x.is_a("IfcRelDefinesByProperties")]:
                self.f.remove(rel)
            for p in list(satz.HasProperties):
                self.f.remove(p)
            self.f.remove(satz)
        for klasse in ("IfcBuildingElementPart", "IfcCovering"):
            for e in self.f.by_type(klasse):
                if EIGEN in el.get_psets(e, psets_only=True, should_inherit=False) and (klasse == "IfcBuildingElementPart" or e.CoversSpaces):
                    for rel in getattr(e, "CoversSpaces", None) or []:
                        self.f.remove(rel)
                    run("root.remove_product", self.f, product=e)

    def finden(self, z: dict):
        return self.nach_guid.get(_kennung(z))

    def _kontext(self):
        k = darstellung.get_context(self.f, "Model", "Body", "MODEL_VIEW") or darstellung.get_context(self.f, "Model", "Body") or darstellung.get_context(self.f, "Model")
        return k or run("context.add_context", self.f, context_type="Model")

    # ---- Bausteine ----
    def anlegen(self, klasse: str, guid: str, name: str, art: str | None = None):
        e = run("root.create_entity", self.f, ifc_class=klasse, name=name or None)
        e.GlobalId = guid
        if art and hasattr(e, "PredefinedType"):
            e.PredefinedType = art
        self.nach_guid[guid] = e
        return e

    def struktur(self) -> None:
        f, m = self.f, self.m
        haeuser = self.gebaeude = {}
        vorhanden = f.by_type("IfcBuilding")
        for g in m["gebaeude"]:
            h = self.finden(g)
            if h is None or not h.is_a("IfcBuilding"):
                if len(vorhanden) == 1 and len(m["gebaeude"]) == 1:
                    h = vorhanden[0]
                else:
                    h = self.anlegen("IfcBuilding", _kennung(g), g["name"])
                    ort = self.grundstueck if not self.aus_plan else (f.by_type("IfcSite") or f.by_type("IfcProject"))[0]
                    run("aggregate.assign_object", f, products=[h], relating_object=ort)
            haeuser[g["id"]] = h
        self.geschoss, self.hoehe = {}, {}
        for g in m["geschosse"]:
            s = self.finden(g)
            aus_netz = next((x["ebene"] for x in self.netz.get("geschosse", []) if x["k"] == g["kennung"]), None)
            z = aus_netz if aus_netz is not None else g["unten"]
            if s is None:
                s = self.anlegen("IfcBuildingStorey", _kennung(g), g["name"])
                s.Elevation = z * self.laenge
                run("aggregate.assign_object", f, products=[s], relating_object=haeuser.get(g["gebaeude"]) or next(iter(haeuser.values()), None) or f.by_type("IfcProject")[0])
                self.setzen(s, z)
            self.geschoss[g["id"]], self.hoehe[g["id"]] = s, z

    def raeume(self) -> None:
        f = self.f
        raum = self.raum = {}
        for r in self.m["raeume"]:
            s = self.finden(r)
            if s is None:
                s = self.anlegen("IfcSpace", _kennung(r), r["nummer"] or r["name"])
                s.LongName = r["name"] or None
                ort = self.geschoss.get(r["geschoss"])
                if ort is not None:
                    run("aggregate.assign_object", f, products=[s], relating_object=ort)
                self._raumkoerper(s, r)
            elif r["nameSetzen"]:
                s.LongName = r["name"] or s.LongName
                s.Name = r["nummer"] or s.Name
            raum[r["id"]] = s
            self.mengen(s, "Qto_SpaceBaseQuantities", {"NetFloorArea": self._f(r["flaeche"]), "Height": self._l(r["hoehe"]), "NetPerimeter": self._l(r["umfang"]), "NetVolume": self._v(r["volumen"])}, nur_fehlende=True)
            self.eigenes(s, {"Nutzung": r["nutzung"], "Zustand": {"NEW": "neu", "EXISTING": "Bestand", "DEMOLISH": "entfällt"}[r["status"]]}, r["herkunft"])
            self._raumflaechen(s, r)
        for w in self.m["wohnungen"]:   # eine Zone fasst Räume zusammen, ohne neue Ebene der Hierarchie
            if w["raeume"]:
                w = {**w, "kennung": ""}
                z = self.finden(w) or self.anlegen("IfcZone", _kennung(w), w["name"])
                run("group.assign_group", f, products=[raum[i] for i in w["raeume"]], group=z)

    def _raumflaechen(self, s, r: dict) -> None:
        """Boden, Wand und Decke eines Raums: Bekleidungen mit eigenem Aufbau, sie gehören zu ihrem Raum."""
        teile = []
        for i, x in enumerate(r["flaechen"]):
            e = self.anlegen("IfcCovering", _abgeleitet(r, f"flaeche:{x['titel']}:{i}"), " · ".join(t for t in (x["titel"], x["aufbau"]) if t), RAUMFLAECHE.get(x["teil"]))
            ort = self.geschoss.get(r["geschoss"])
            if ort is not None:
                run("spatial.assign_container", self.f, products=[e], relating_structure=ort)
            self.status(e, x["status"])
            self.aufbau(e, {**r, **x, "schichtenAusDatei": False, "uwert": None})
            self.mengen(e, "Qto_CoveringBaseQuantities", {"NetArea": self._f(x["flaeche"])})
            self.eigenes(e, {"Aufbau": x["aufbau"]}, x["herkunft"])
            teile.append(e)
        if teile:
            self.f.create_entity("IfcRelCoversSpaces", GlobalId=ifcopenshell.guid.new(), OwnerHistory=teile[0].OwnerHistory, **{"RelatedSpace" if self.alt else "RelatingSpace": s, "RelatedCoverings": teile})

    def bauteile(self) -> None:
        for b in self.m["bauteile"]:
            klasse, art = KLASSEN.get(b["art"], SONST)
            e = self.finden(b)
            neu = e is None
            if neu:
                e = self.anlegen(klasse, _kennung(b), b["name"], art)
                if hasattr(e, "ObjectType"):
                    e.ObjectType = b["artTitel"]
                ort = self.geschoss.get(b["geschoss"]) or next(iter(self.f.by_type("IfcBuilding")), None)
                if ort is not None:
                    run("spatial.assign_container", self.f, products=[e], relating_structure=ort)
                if b["art"] in ("fenster", "tuer"):
                    e.OverallWidth, e.OverallHeight = self._l(b["laenge"]), self._l(b["hoehe"])
            elif b["nameSetzen"] and b["name"]:
                e.Name = b["name"]
            self.bauteil[b["id"]] = e
        for b in self.m["bauteile"]:
            e = self.bauteil[b["id"]]
            if e.is_a("IfcFeatureElement"):   # Fenster und Türen als Öffnung (Allplan): Der Zustand steht an der Öffnung
                self.eigenes(e, {"Zustand": b["zustand"], "Aufbau": b["aufbau"]}, b["herkunft"])
                continue
            koerper = "" if getattr(e, "Representation", None) is not None else self._bauteilkoerper(e, b)
            self.status(e, b["status"])
            satz = NORMSATZ.get(e.is_a())
            if satz:
                if b["lage"]:
                    self.eigenschaft(e, satz, "IsExternal", self.f.create_entity("IfcBoolean", b["lage"] == "aussen"), nur_fehlend=True)
                if b["tragend"] in ("ja", "nein") and e.is_a() not in ("IfcWindow", "IfcDoor", "IfcCovering"):
                    self.eigenschaft(e, satz, "LoadBearing", self.f.create_entity("IfcBoolean", b["tragend"] == "ja"), nur_fehlend=True)
                if b["uwert"]:
                    self.eigenschaft(e, satz, "ThermalTransmittance", self.f.create_entity("IfcThermalTransmittanceMeasure", round(b["uwert"], 3)))
            self.aufbau(e, b)
            if not b["mengeAusDatei"]:
                qto, name = MENGENSATZ.get("IfcWall" if e.is_a("IfcWall") else e.is_a(), (None, None))
                if qto and b["einheit"] == "m2":
                    self.mengen(e, qto, {name: self._f(b["menge"])})
            einh = {"m2": "m²", "m3": "m³", "m": "m", "stk": "Stück", "psch": "pauschal"}.get(b["einheit"], b["einheit"])
            self.eigenes(e, {"Zustand": b["zustand"], "Kostengruppe (DIN 276)": b["kostengruppe"], "Aufbau": b["aufbau"], "Vorlage im Bauteil-Baukasten": b["vorlage"],
                             "Menge": f"{b['menge']:g} {einh}".replace(".", ",") if b["menge"] is not None else "", "Fläche ohne Überstand in m²" if b["art"] == "dach" else "Fläche netto in m²": b["flaeche"], "Körper": koerper,
                             "Bestandteile": "" if any(e.is_a(k) for k in SCHICHTIG) else " · ".join(s["material"] for s in b["schichten"])}, b["herkunft"])

    def leistungen(self) -> None:
        """Was zu tun ist, an dem Bauteil, Raum oder Gebäude, zu dem es gehört: je Leistung eine Eigenschaft mit Menge, Art und Kostengruppe."""
        je = {}
        for x in self.m.get("leistungen", []):
            je.setdefault((x["an"], x["id"]), []).append(x)
        ziele = {"bauteil": self.bauteil, "raum": self.raum, "gebaeude": self.gebaeude}
        for (an, wer), liste in je.items():
            e = ziele[an].get(wer)
            if e is None:
                continue
            werte = {}
            for x in liste:
                name, n = x["name"] or "Leistung", 2
                while name in werte:   # im Satz gibt es jeden Namen einmal
                    name, n = f"{x['name'] or 'Leistung'} ({n})", n + 1
                werte[name] = x["text"] or "ohne Menge"
            self._satz_anlegen(e, LEISTUNGEN, "IfcPropertySet", HasProperties=[self.f.create_entity("IfcPropertySingleValue", Name=k, NominalValue=self.f.create_entity("IfcText", w)) for k, w in werte.items()])

    # ---- Körper ----
    def setzen(self, e, z: float) -> None:
        matrix = np.eye(4)
        matrix[2, 3] = z
        run("geometry.edit_object_placement", self.f, product=e, matrix=matrix)

    def _netzkoerper(self, e, t: dict) -> None:
        """Die Dreiecke aus dem 3D-Netz des Plans (Punkte in cm, Weltkoordinaten)."""
        punkte = (np.array(t["v"], dtype=float).reshape(-1, 3) / 100).tolist()
        rep = run("geometry.add_mesh_representation", self.f, context=self.koerper, vertices=[punkte], faces=[np.array(t["i"]).reshape(-1, 3).tolist()])
        run("geometry.assign_representation", self.f, product=e, representation=rep)
        self.setzen(e, 0.0)

    def _bauteilkoerper(self, e, b: dict) -> str:
        t = self.netzteile.get(b["kennung"])
        if t is not None and t["v"]:
            self._netzkoerper(e, t)
            return "aus dem Plan"
        alt = self.bauteil.get(b.get("statt") or "")
        if alt is not None and getattr(alt, "Representation", None) is not None:   # das Neue steht, wo das Alte stand
            e.Representation = el.copy_deep(self.f, alt.Representation, exclude=["IfcRepresentationContext", "IfcPresentationLayerAssignment"])
            e.ObjectPlacement = alt.ObjectPlacement
            return "wie das Bauteil, das es ersetzt"
        if b.get("form"):
            self._form(e, b["form"])
            return "angenommen aus Fläche und Höhe des Geschosses (Rechteck 1,5 : 1)"
        return ""

    def _punkte(self, p):
        return self.f.create_entity("IfcPolyline", [self.f.create_entity("IfcCartesianPoint", [float(x) * self.laenge, float(y) * self.laenge]) for x, y in [*p, p[0]]])

    def _zug(self, flaeche, hoehe: float, ort=(0.0, 0.0, 0.0), quer: bool = False):
        """Eine Fläche, zu einem Körper gezogen: nach oben – oder `quer`: Die Fläche steht in der Ebene y–z und wird entlang x gezogen."""
        f = self.f
        richtung = [f.create_entity("IfcDirection", (1.0, 0.0, 0.0)), f.create_entity("IfcDirection", (0.0, 1.0, 0.0))] if quer else []
        return f.create_entity("IfcExtrudedAreaSolid", SweptArea=flaeche, Position=f.create_entity("IfcAxis2Placement3D", f.create_entity("IfcCartesianPoint", [float(p) * self.laenge for p in ort]), *richtung),
                               ExtrudedDirection=f.create_entity("IfcDirection", (0.0, 0.0, 1.0)), Depth=float(hoehe) * self.laenge)

    def _ziehen(self, e, flaeche, hoehe: float, lage: np.ndarray) -> None:
        self._setzen(e, [self._zug(flaeche, hoehe)], lage)

    def _setzen(self, e, koerper: list, lage: np.ndarray) -> None:
        f = self.f
        rep = f.create_entity("IfcShapeRepresentation", ContextOfItems=self.koerper, RepresentationIdentifier="Body", RepresentationType="SweptSolid", Items=koerper)
        run("geometry.assign_representation", f, product=e, representation=rep)
        run("geometry.edit_object_placement", f, product=e, matrix=lage)

    def _form(self, e, k: dict) -> None:
        f, x, y, d = self.f, k["x"] / 2, k["y"] / 2, k["d"]
        lage = np.eye(4)
        dx, dy = k.get("dx") or 0.0, k.get("dy") or 0.0   # ein Anbau steht neben dem Haus
        lage[:2, 3] = dx, dy
        rechteck = [(-x, -y), (x, -y), (x, y), (-x, y)]
        profil = lambda p: f.create_entity("IfcArbitraryClosedProfileDef", "AREA", None, self._punkte(p))  # noqa: E731
        if k["art"] == "ring" and k.get("first"):   # Dachgeschoss: zwei Giebelwände bis zum First, dazwischen der Drempel
            h, s = k["h"], k["h"] + k["first"]
            giebel = [(-y, 0), (y, 0), (y, h), (0, s), (-y, h)] if h > 0 else [(-y, 0), (y, 0), (0, s)]
            lage[2, 3] = k["z"]
            drempel = [self._zug(profil([(-x + d, a), (x - d, a), (x - d, a + d), (-x + d, a + d)]), h) for a in (-y, y - d)] if h > 0 else []
            self._setzen(e, [self._zug(profil(giebel), d, (a, 0.0, 0.0), quer=True) for a in (-x, x - d)] + drempel, lage)
        elif k["art"] == "ring" and k.get("offen"):   # an dieser Längsseite steht das Haus: drei Wände
            s = 1 if k["offen"] == "vorn" else -1
            u = [(-x, -y * s), (-x + d, -y * s), (-x + d, (y - d) * s), (x - d, (y - d) * s), (x - d, -y * s), (x, -y * s), (x, y * s), (-x, y * s)]
            lage[2, 3] = k["z"]
            self._ziehen(e, f.create_entity("IfcArbitraryClosedProfileDef", "AREA", None, self._punkte(u)), k["h"], lage)
        elif k["art"] == "ring":
            lage[2, 3] = k["z"]
            innen = [(-x + d, -y + d), (-x + d, y - d), (x - d, y - d), (x - d, -y + d)]
            self._ziehen(e, f.create_entity("IfcArbitraryProfileDefWithVoids", "AREA", None, self._punkte(rechteck), [self._punkte(innen)]), k["h"], lage)
        elif k["art"] == "dach" and k.get("first"):
            # Querschnitt quer zum First, über die Länge gezogen: Profil in der Ebene y–z
            h, dz = k["first"], d * (1 + (k["first"] / y) ** 2) ** 0.5
            lage[:3, 0], lage[:3, 1], lage[:3, 2], lage[:3, 3] = (0, 1, 0), (0, 0, 1), (1, 0, 0), (dx - x, dy, k["z"])
            self._ziehen(e, f.create_entity("IfcArbitraryClosedProfileDef", "AREA", None, self._punkte([(-y, 0), (0, h), (y, 0), (y, dz), (0, h + dz), (-y, dz)])), 2 * x, lage)
        else:
            lage[2, 3] = k["z"] if k["art"] == "dach" else k["z"] - d   # Decke und Bodenplatte: Oberkante, Flachdach: liegt auf
            self._ziehen(e, f.create_entity("IfcArbitraryClosedProfileDef", "AREA", None, self._punkte(rechteck)), d, lage)

    def _raumkoerper(self, s, r: dict) -> None:
        t, u = self.netzraeume.get(r["kennung"]), self.netzflaechen.get(r["kennung"])
        if t is not None and t["v"]:
            self._netzkoerper(s, t)
        elif u is not None:   # aus den Wänden ermittelter Raum: sein Umriss, so hoch wie der Raum
            lage = np.eye(4)
            lage[2, 3] = self.hoehe.get(r["geschoss"], 0.0)
            self._ziehen(s, self.f.create_entity("IfcArbitraryClosedProfileDef", "AREA", None, self._punkte(u["u"])), r["hoehe"] or u.get("h") or 2.5, lage)

    # ---- Aufbau ----
    def stoff(self, name: str):
        if name not in self.stoffe:
            self.stoffe[name] = next((s for s in self.f.by_type("IfcMaterial") if s.Name == name), None) or self.f.create_entity("IfcMaterial", Name=name)
        return self.stoffe[name]

    def aufbau(self, e, b: dict) -> None:
        """Der Aufbau als Schichtenfolge des Bauteils – und jede Schicht als eigenes Teil mit ihrer Menge und ihrem Zustand."""
        if not b["schichten"] or not any(e.is_a(k) for k in SCHICHTIG):
            return
        f = self.f
        if not b["schichtenAusDatei"]:
            dicken = [s for s in b["schichten"] if s["dicke"]]
            if dicken:
                if el.get_material(e, should_inherit=False) is not None:
                    run("material.unassign_material", f, products=[e])
                satz = f.create_entity("IfcMaterialLayerSet", MaterialLayers=[f.create_entity("IfcMaterialLayer", Material=self.stoff(s["material"]), LayerThickness=s["dicke"] / 100 * self.laenge) for s in dicken], LayerSetName=b["aufbau"] or None)
                f.create_entity("IfcRelAssociatesMaterial", GlobalId=ifcopenshell.guid.new(), OwnerHistory=e.OwnerHistory, RelatedObjects=[e], RelatingMaterial=satz)
        if not self.teile or el.get_parts(e):
            return
        flaeche = b["flaeche"] if b.get("flaeche") else b.get("menge") if b.get("einheit") == "m2" else None
        teile = []
        for i, s in enumerate(b["schichten"], start=1):
            t = self.anlegen("IfcBuildingElementPart", _abgeleitet(b, f"schicht:{e.GlobalId}:{i}"), s["material"])
            f.create_entity("IfcRelAssociatesMaterial", GlobalId=ifcopenshell.guid.new(), OwnerHistory=t.OwnerHistory, RelatedObjects=[t], RelatingMaterial=self.stoff(s["material"]))
            self.mengen(t, "Qto_BuildingElementPartBaseQuantities", {"NetArea": self._f(flaeche), "Width": self._l(s["dicke"] / 100 if s["dicke"] else None), "NetVolume": self._v(flaeche * s["dicke"] / 100 if flaeche and s["dicke"] else None)})
            self.eigenes(t, {"Schicht": i, "Zustand": {"NEW": "neu", "EXISTING": "Bestand", "DEMOLISH": "entfällt"}[s["status"]], "Dicke in cm": s["dicke"], "λ in W/(m·K)": s["lambda"], "Gefach": s.get("gefach", "")}, {})
            teile.append(t)
        run("aggregate.assign_object", f, products=teile, relating_object=e)

    # ---- Eigenschaften und Mengen ----
    def _satz(self, e, name: str):
        """Der Eigenschaftssatz dieses Bauteils allein – teilt es ihn mit anderen, bekommt es seinen eigenen."""
        for rel in getattr(e, "IsDefinedBy", None) or []:
            if not rel.is_a("IfcRelDefinesByProperties"):
                continue
            s = rel.RelatingPropertyDefinition
            if not s.is_a("IfcPropertySetDefinition") or s.Name != name:
                continue
            if len(rel.RelatedObjects) > 1 or self.f.get_total_inverses(s) > 1:
                eigen = el.copy_deep(self.f, s, exclude=["IfcUnit", "IfcOwnerHistory"])
                eigen.GlobalId = ifcopenshell.guid.new()
                andere = [x for x in rel.RelatedObjects if x != e]
                if andere:
                    rel.RelatedObjects = andere
                    self.f.create_entity("IfcRelDefinesByProperties", GlobalId=ifcopenshell.guid.new(), OwnerHistory=rel.OwnerHistory, RelatedObjects=[e], RelatingPropertyDefinition=eigen)
                else:
                    rel.RelatingPropertyDefinition = eigen
                return eigen
            return s
        return None

    def _satz_anlegen(self, e, name: str, klasse: str, **mehr):
        s = self.f.create_entity(klasse, GlobalId=ifcopenshell.guid.new(), OwnerHistory=e.OwnerHistory, Name=name, **mehr)
        self.f.create_entity("IfcRelDefinesByProperties", GlobalId=ifcopenshell.guid.new(), OwnerHistory=e.OwnerHistory, RelatedObjects=[e], RelatingPropertyDefinition=s)
        return s

    def eigenschaft(self, e, satz: str, name: str, wert, nur_fehlend: bool = False, liste: bool = False) -> None:
        s = self._satz(e, satz)
        da = next((p for p in (s.HasProperties if s else []) if p.Name == name), None)
        if da is not None and nur_fehlend:
            return
        neu = self.f.create_entity("IfcPropertyEnumeratedValue", Name=name, EnumerationValues=[wert]) if liste else self.f.create_entity("IfcPropertySingleValue", Name=name, NominalValue=wert)
        if s is None:
            self._satz_anlegen(e, satz, "IfcPropertySet", HasProperties=[neu])
        else:
            s.HasProperties = [neu if p == da else p for p in s.HasProperties] if da is not None else [*s.HasProperties, neu]

    def status(self, e, st: str) -> None:
        """Neubau, Bestand, Abbruch – als Eigenschaft der Norm und, wo Allplan sie selbst geschrieben hat, auch in seinen Attributen."""
        satz = NORMSATZ.get(e.is_a())
        if satz:
            self.eigenschaft(e, satz, "Status", self.f.create_entity("IfcLabel", st), liste=True)
        if self.aus_plan and "AllplanAttributes" in el.get_psets(e, psets_only=True, should_inherit=False):
            offen = list(self._satz(e, "AllplanAttributes").HasProperties)
            while offen:
                p = offen.pop()
                if p.is_a("IfcComplexProperty"):
                    offen.extend(p.HasProperties)
                elif p.is_a("IfcPropertySingleValue") and p.Name == "Status":
                    p.NominalValue = self.f.create_entity("IfcText", ALLPLAN[st])

    def eigenes(self, e, werte: dict, herkunft: dict) -> None:
        """Was nur das Bauportal weiß, und woher jeder Wert kommt (Konzept: „Es muss speichern, warum ein Wert angenommen wurde“)."""
        def wert(w):
            return self.f.create_entity("IfcText", w) if isinstance(w, str) else self.f.create_entity("IfcInteger", w) if isinstance(w, int) else self.f.create_entity("IfcReal", float(w))
        for satz, inhalt in ((EIGEN, werte), (HERKUNFT, herkunft)):
            P = [self.f.create_entity("IfcPropertySingleValue", Name=k, NominalValue=wert(w)) for k, w in inhalt.items() if w not in (None, "")]
            if not P:
                continue
            da = self._satz(e, satz)   # eine Datei, die das Bauportal schon einmal ausgegeben hat
            if da is not None:
                da.HasProperties = P
            else:
                self._satz_anlegen(e, satz, "IfcPropertySet", HasProperties=P)

    def mengen(self, e, satz: str, werte: dict, nur_fehlende: bool = False) -> None:
        werte = {k: w for k, w in werte.items() if w}
        s = self._satz(e, satz)
        da = {q.Name: q for q in (s.Quantities if s else [])}
        neu = []
        for name, w in werte.items():
            if name in da and nur_fehlende:
                continue
            art = "Volume" if "Volume" in name else "Area" if "Area" in name else "Length"
            if name in da and da[name].is_a(f"IfcQuantity{art}"):
                setattr(da[name], f"{art}Value", w)
            else:
                neu.append(self.f.create_entity(f"IfcQuantity{art}", Name=name, **{f"{art}Value": w}))
        if not neu:
            return
        if s is None:
            self._satz_anlegen(e, satz, "IfcElementQuantity", Quantities=neu)
        else:
            s.Quantities = [*s.Quantities, *neu]

    def _l(self, w): return None if w is None else w * self.laenge   # noqa: E704
    def _f(self, w): return None if w is None else w * self.flaeche   # noqa: E704
    def _v(self, w): return None if w is None else w * self.volumen   # noqa: E704


def ausgeben(modell: dict, pfad: str | None, netz: dict | None, schichten_als_teile: bool, ziel: str) -> None:
    s = Schreiber(modell, pfad, netz, schichten_als_teile)
    s.struktur()
    s.raeume()
    s.bauteile()
    s.leistungen()
    s.f.header.file_name.name = modell.get("datei") or "Gebäudemodell.ifc"
    s.f.write(ziel)


def netz_lesen(roh: bytes | None) -> dict | None:
    return json.loads(gzip.decompress(roh)) if roh else None
