// Welche Dateiarten ein Vorschaubild bekommen (vom Dateidienst, dienste/dateidienst) – und welche der Browser selbst zeigen kann.
// Wie bisher: PDF die erste Seite, Bilder verkleinert, Office (DOCX, XLSX, PPTX, OpenDocument, TXT, CSV) und CAD (DXF gezeichnet,
// DWG/DWF/SketchUp/Revit … das mitgebrachte Bild). Muss zu office_cad.py und vorschaubild() im Dateidienst passen.

/** zeigt der Browser selbst (Ansehen im Vollbild) */
const ZEIGBAR = ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tif', 'tiff'];
const OFFICE = ['docx', 'xlsx', 'xlsm', 'pptx', 'odt', 'ods', 'odp', 'txt', 'csv'];
const CAD = ['dxf', 'dwg', 'dwf', 'dwfx', 'skp', 'rvt', '3dm', 'pln', 'pla', 'vwx'];
/** bekommt ein Vorschaubild */
export const MIT_VORSCHAU = [...ZEIGBAR, ...OFFICE, ...CAD];
