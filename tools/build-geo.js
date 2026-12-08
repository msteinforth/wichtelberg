// Erzeugt die Kartendaten für /admin/karte (einmalig, Ergebnis liegt in src/geo/).
//
//   node tools/build-geo.js <ordner-mit-geonames-txt> <world-atlas/countries-50m.json>
//
// Benötigt das npm-Paket topojson-client (nur zum Erzeugen, nicht zur Laufzeit).
// Quellen:
//   - Postleitzahlen: GeoNames (https://download.geonames.org/export/zip/), Lizenz CC BY 4.0
//   - Ländergrenzen: Natural Earth 1:50m über world-atlas, gemeinfrei
// Projektion (muss zu src/Geo.php passen): x = lon * 68.2, y = (60 - lat) * 100
const fs = require('fs');
const path = require('path');
const topojson = require('topojson-client');

const [srcDir, atlasFile] = process.argv.slice(2);
const outDir = path.join(__dirname, '..', 'src', 'geo');
const KX = 68.2, KY = 100, LAT0 = 60;
const px = (lon) => Math.round(lon * KX * 10) / 10;
const py = (lat) => Math.round((LAT0 - lat) * KY * 10) / 10;

// 1) PLZ -> Mittelpunkt (Durchschnitt aller Orte mit dieser PLZ), 2 Nachkommastellen (~1 km)
for (const cc of ['DE', 'AT', 'CH', 'IT']) {
  const acc = {};
  for (const line of fs.readFileSync(path.join(srcDir, `${cc}.txt`), 'utf8').split('\n')) {
    const f = line.split('\t');
    if (f.length < 11 || f[0] !== cc) continue;
    const plz = f[1].trim(), lat = parseFloat(f[9]), lon = parseFloat(f[10]);
    if (!plz || isNaN(lat) || isNaN(lon)) continue;
    (acc[plz] ||= [0, 0, 0]);
    acc[plz][0] += lat; acc[plz][1] += lon; acc[plz][2]++;
  }
  const out = {};
  for (const [plz, [la, lo, n]] of Object.entries(acc).sort()) out[plz] = [Math.round(la / n * 100) / 100, Math.round(lo / n * 100) / 100];
  fs.writeFileSync(path.join(outDir, `postal-${cc}.json`), JSON.stringify(out));
  console.log(cc, Object.keys(out).length, 'PLZ');
}

// 2) Ländergrenzen im Ausschnitt Mitteleuropa/Italien als SVG-Pfade
const topo = JSON.parse(fs.readFileSync(atlasFile, 'utf8'));
const fc = topojson.feature(topo, topo.objects.countries);
const MAIN = { '276': 'DE', '040': 'AT', '756': 'CH', '380': 'IT' };
const BOX = { minLon: -6, maxLon: 28, minLat: 33, maxLat: 59 };
// Nachbarn als grauer Hintergrund (ISO 3166 numerisch)
const NEIGHBORS = new Set(['250', '056', '528', '442', '208', '616', '203', '703', '705', '348', '191', '070', '688', '499', '008', '438', '674', '336', '492', '826', '724', '788', '012', '470', '300', '807', '752', '440', '428', '112', '804', '642', '100', '498', '372', '578']);
const ringPath = (ring) => {
  let d = '', last = '';
  ring.forEach(([lon, lat], i) => {
    const p = `${px(lon)} ${py(lat)}`;
    if (p === last) return;
    d += (i === 0 ? 'M' : 'L') + p;
    last = p;
  });
  return d + 'Z';
};
const countries = [];
for (const f of fc.features) {
  if (!MAIN[f.id] && !NEIGHBORS.has(f.id)) continue;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
  let d = '';
  for (const poly of polys) {
    const outer = poly[0];
    const inBox = outer.some(([lon, lat]) => lon >= BOX.minLon && lon <= BOX.maxLon && lat >= BOX.minLat && lat <= BOX.maxLat);
    if (inBox) d += poly.map(ringPath).join('');
  }
  if (d) countries.push({ id: MAIN[f.id] || null, name: f.properties.name, d });
}
fs.writeFileSync(path.join(outDir, 'basemap.json'), JSON.stringify(countries));
console.log('basemap', countries.length, 'Länder,', Math.round(fs.statSync(path.join(outDir, 'basemap.json')).size / 1024), 'KB');
