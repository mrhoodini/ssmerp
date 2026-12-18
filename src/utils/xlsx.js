// Penulis .xlsx minimal TANPA dependensi tambahan (hanya zlib bawaan Node).
// Mendukung: banyak sheet, gaya (bold, warna, isian, border, format angka, rata), merge, lebar kolom, freeze pane,
// dan diagram lingkaran (pie) native Excel via sheet.addPie(...) — datanya mengacu ke sel di sheet yang sama.
const zlib = require('zlib');

// ---- CRC32 + ZIP ----------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  files.forEach(({ name, data }) => {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const comp = zlib.deflateRawSync(raw);
    const crc = crc32(raw);

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0x0800, 6); // UTF-8 names
    lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0x21, 12); // 1980-01-01
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    locals.push(lh, nameBuf, comp);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12);
    ch.writeUInt16LE(0x21, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    centrals.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + comp.length;
  });
  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

// ---- Helper XML -----------------------------------------------------------
const esc = (v) =>
  String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // buang karakter kontrol yang tidak valid di XML
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

function colName(i) {
  // i: 0-based
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const ref = (r, c) => `${colName(c)}${r + 1}`; // r,c 0-based
const absRef = (r, c) => `$${colName(c)}$${r + 1}`;

// ---- Diagram lingkaran (pie) ---------------------------------------------
const NS_C = 'http://schemas.openxmlformats.org/drawingml/2006/chart';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// spec: { title, cats:[..], vals:[..], catRange:[r1,c1,r2,c2], valRange:[r1,c1,r2,c2],
//         from:[row,col], to:[row,col], colors:['RRGGBB',..] }  (semua index 0-based)
function pieChartXml(sheetName, spec) {
  const q = `'${String(sheetName).replace(/'/g, "''")}'`;
  const rng = ([r1, c1, r2, c2]) => `${q}!${absRef(r1, c1)}:${absRef(r2, c2)}`;
  const n = spec.vals.length;
  const dPts = spec.vals
    .map((_, i) => {
      const color = spec.colors[i % spec.colors.length];
      return (
        `<c:dPt><c:idx val="${i}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>` +
        '<a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:dPt>'
      );
    })
    .join('');
  const catCache = spec.cats.map((c, i) => `<c:pt idx="${i}"><c:v>${esc(c)}</c:v></c:pt>`).join('');
  const valCache = spec.vals.map((v, i) => `<c:pt idx="${i}"><c:v>${Number(v) || 0}</c:v></c:pt>`).join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<c:chartSpace xmlns:c="${NS_C}" xmlns:a="${NS_A}" xmlns:r="${NS_R}">` +
    '<c:roundedCorners val="0"/>' +
    '<c:chart>' +
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1100" b="1"/></a:pPr>` +
    `<a:r><a:rPr lang="id-ID" sz="1100" b="1"/><a:t>${esc(spec.title || '')}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` +
    '<c:autoTitleDeleted val="0"/>' +
    '<c:plotArea><c:layout/>' +
    '<c:pieChart><c:varyColors val="1"/>' +
    '<c:ser><c:idx val="0"/><c:order val="0"/>' +
    `<c:tx><c:v>${esc(spec.seriesName || 'M³')}</c:v></c:tx>` +
    dPts +
    '<c:dLbls><c:numFmt formatCode="0.0%;-0.0%;;" sourceLinked="0"/>' +
    '<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>' +
    '<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1000" b="1"/></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr>' +
    '<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/>' +
    '<c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="1"/></c:dLbls>' +
    `<c:cat><c:strRef><c:f>${esc(rng(spec.catRange))}</c:f><c:strCache><c:ptCount val="${n}"/>${catCache}</c:strCache></c:strRef></c:cat>` +
    `<c:val><c:numRef><c:f>${esc(rng(spec.valRange))}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${n}"/>${valCache}</c:numCache></c:numRef></c:val>` +
    '</c:ser><c:firstSliceAng val="0"/></c:pieChart>' +
    '</c:plotArea>' +
    '<c:legend><c:legendPos val="r"/><c:overlay val="0"/></c:legend>' +
    '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/>' +
    '</c:chart></c:chartSpace>'
  );
}

function drawingXml(charts) {
  const anchors = charts
    .map((ch, i) => {
      const [r1, c1] = ch.from;
      const [r2, c2] = ch.to;
      return (
        '<xdr:twoCellAnchor>' +
        `<xdr:from><xdr:col>${c1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r1}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
        `<xdr:to><xdr:col>${c2}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r2}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
        '<xdr:graphicFrame macro="">' +
        `<xdr:nvGraphicFramePr><xdr:cNvPr id="${i + 2}" name="Diagram ${i + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
        '<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>' +
        `<a:graphic><a:graphicData uri="${NS_C}"><c:chart xmlns:c="${NS_C}" xmlns:r="${NS_R}" r:id="rId${i + 1}"/></a:graphicData></a:graphic>` +
        '</xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>'
      );
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="${NS_A}">${anchors}</xdr:wsDr>`
  );
}

// ---- Registry gaya --------------------------------------------------------
// spec: { bold, size, color:'RRGGBB', fill:'RRGGBB', numFmt:'#,##0.00', h:'left|center|right', v:'center', border:true, wrap:true }
function createStyles() {
  const fonts = ['<font><sz val="10"/><name val="Calibri"/></font>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  const numFmts = [];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const cache = new Map();

  const idxOf = (list, xml) => {
    const i = list.indexOf(xml);
    if (i >= 0) return i;
    list.push(xml);
    return list.length - 1;
  };

  function get(spec = {}) {
    const key = JSON.stringify(spec);
    if (cache.has(key)) return cache.get(key);

    const font =
      `<font>${spec.bold ? '<b/>' : ''}<sz val="${spec.size || 10}"/>` +
      `${spec.color ? `<color rgb="FF${spec.color}"/>` : ''}<name val="Calibri"/></font>`;
    const fill = spec.fill
      ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${spec.fill}"/><bgColor indexed="64"/></patternFill></fill>`
      : null;
    const side = (n) => `<${n} style="thin"><color rgb="FFBFBFBF"/></${n}>`;
    const border = spec.border
      ? `<border>${side('left')}${side('right')}${side('top')}${side('bottom')}<diagonal/></border>`
      : null;

    let numFmtId = 0;
    if (spec.numFmt) {
      let i = numFmts.indexOf(spec.numFmt);
      if (i < 0) {
        numFmts.push(spec.numFmt);
        i = numFmts.length - 1;
      }
      numFmtId = 164 + i;
    }

    const fontId = idxOf(fonts, font);
    const fillId = fill ? idxOf(fills, fill) : 0;
    const borderId = border ? idxOf(borders, border) : 0;
    const align =
      `<alignment horizontal="${spec.h || 'general'}" vertical="${spec.v || 'center'}"` +
      `${spec.wrap ? ' wrapText="1"' : ''}/>`;
    xfs.push(
      `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" ` +
        `applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align}</xf>`
    );
    const id = xfs.length - 1;
    cache.set(key, id);
    return id;
  }

  function xml() {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      (numFmts.length
        ? `<numFmts count="${numFmts.length}">${numFmts
            .map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`)
            .join('')}</numFmts>`
        : '') +
      `<fonts count="${fonts.length}">${fonts.join('')}</fonts>` +
      `<fills count="${fills.length}">${fills.join('')}</fills>` +
      `<borders count="${borders.length}">${borders.join('')}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    );
  }

  return { get, xml };
}

// ---- Workbook -------------------------------------------------------------
function createWorkbook() {
  const styles = createStyles();
  const sheets = [];

  function addSheet(name) {
    const rows = new Map(); // baris -> Map(kolom -> { v, s })
    const rowOf = (r) => rows.get(r) || rows.set(r, new Map()).get(r);
    const merges = [];
    const colWidths = [];
    const rowHeights = new Map();
    let freeze = null;
    let filterRef = null;
    let filterHidden = [];
    let landscape = true;
    let gridLines = true;
    let pagesWide = 1;
    const charts = [];

    const sheet = {
      name: String(name).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet',
      charts,
      // Diagram lingkaran: lihat pieChartXml untuk bentuk spec
      addPie(spec) {
        charts.push(spec);
        return sheet;
      },
      // v boleh { f: 'SUBTOTAL(109,A1:A9)', v: 123 } = rumus beserta hasilnya (hasil tampil juga tanpa dihitung ulang)
      set(r, c, v, spec) {
        rowOf(r).set(c, { v, s: spec ? styles.get(spec) : 0 });
        return sheet;
      },
      style(r, c, spec) {
        // beri gaya ke sel kosong (untuk area merge)
        const row = rowOf(r);
        const cur = row.get(c);
        row.set(c, { v: cur ? cur.v : null, s: styles.get(spec) });
        return sheet;
      },
      merge(r1, c1, r2, c2) {
        merges.push(`${ref(r1, c1)}:${ref(r2, c2)}`);
        return sheet;
      },
      width(c, w) {
        colWidths[c] = w;
        return sheet;
      },
      height(r, h) {
        rowHeights.set(r, h);
        return sheet;
      },
      freezeAt(r, c) {
        freeze = { r, c };
        return sheet;
      },
      // hidden: indeks kolom (0 = kolom pertama filter) yang tombol panahnya tidak ditampilkan
      autoFilter(r1, c1, r2, c2, hidden = []) {
        filterRef = `${ref(r1, c1)}:${ref(r2, c2)}`;
        filterHidden = hidden;
        return sheet;
      },
      portrait() {
        landscape = false;
        return sheet;
      },
      // Cetak sheet yang lebar: n halaman ke samping, kolom 0..c2 & baris 0..r2 diulang di tiap halaman
      printWide(n, r2, c2) {
        pagesWide = n;
        const q = `'${sheet.name.replace(/'/g, "''")}'`;
        sheet.printTitles = `${q}!$A:$${colName(c2)},${q}!$1:$${r2 + 1}`;
        return sheet;
      },
      // Sembunyikan garis kisi (tampilan seperti dashboard)
      hideGrid() {
        gridLines = false;
        return sheet;
      },
      xml() {
        let maxC = 0;
        let maxR = 0;
        const rowXml = [...rows.keys()]
          .sort((a, b) => a - b)
          .map((r) => {
            maxR = Math.max(maxR, r);
            const cs = [...rows.get(r)]
              .sort((a, b) => a[0] - b[0])
              .map(([c, { v, s }]) => {
                maxC = Math.max(maxC, c);
                const a = ref(r, c);
                const sAttr = s ? ` s="${s}"` : '';
                if (v === null || v === undefined || v === '') return `<c r="${a}"${sAttr}/>`;
                if (typeof v === 'object' && v.f) return `<c r="${a}"${sAttr}><f>${esc(v.f)}</f><v>${Number(v.v) || 0}</v></c>`;
                if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${a}"${sAttr}><v>${v}</v></c>`;
                return `<c r="${a}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
              })
              .join('');
            const h = rowHeights.get(r);
            return `<row r="${r + 1}"${h ? ` ht="${h}" customHeight="1"` : ''}>${cs}</row>`;
          })
          .join('');

        const cols = colWidths.length
          ? `<cols>${colWidths
              .map((w, i) => (w ? `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>` : ''))
              .join('')}</cols>`
          : '';
        const gl = gridLines ? '' : ' showGridLines="0"';
        const pane = freeze
          ? `<sheetViews><sheetView${gl} workbookViewId="0"><pane ${freeze.c ? `xSplit="${freeze.c}" ` : ''}${
              freeze.r ? `ySplit="${freeze.r}" ` : ''
            }topLeftCell="${ref(freeze.r, freeze.c)}" activePane="${
              freeze.r && freeze.c ? 'bottomRight' : freeze.r ? 'bottomLeft' : 'topRight'
            }" state="frozen"/></sheetView></sheetViews>`
          : `<sheetViews><sheetView${gl} workbookViewId="0"/></sheetViews>`;

        return (
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${NS_R}">` +
          '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
          `<dimension ref="A1:${ref(maxR, maxC)}"/>` +
          pane +
          '<sheetFormatPr defaultRowHeight="15"/>' +
          cols +
          `<sheetData>${rowXml}</sheetData>` +
          (filterRef ? `<autoFilter ref="${filterRef}">${filterHidden.map((i) => `<filterColumn colId="${i}" hiddenButton="1"/>`).join('')}</autoFilter>` : '') +
          (merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '') +
          '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>' +
          `<pageSetup paperSize="9" orientation="${landscape ? 'landscape' : 'portrait'}" fitToWidth="${pagesWide}" fitToHeight="0"/>` +
          (charts.length ? '<drawing r:id="rId1"/>' : '') +
          '</worksheet>'
        );
      },
    };
    sheets.push(sheet);
    return sheet;
  }

  function toBuffer() {
    // Berkas drawing + chart untuk sheet yang punya diagram
    const chartFiles = [];
    const chartOverrides = [];
    let chartNo = 0;
    let drawingNo = 0;
    sheets.forEach((s, si) => {
      if (!s.charts.length) return;
      drawingNo += 1;
      const relItems = [];
      s.charts.forEach((spec, ci) => {
        chartNo += 1;
        chartFiles.push({ name: `xl/charts/chart${chartNo}.xml`, data: pieChartXml(s.name, spec) });
        chartOverrides.push(`<Override PartName="/xl/charts/chart${chartNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
        relItems.push(`<Relationship Id="rId${ci + 1}" Type="${NS_R}/chart" Target="../charts/chart${chartNo}.xml"/>`);
      });
      chartFiles.push({ name: `xl/drawings/drawing${drawingNo}.xml`, data: drawingXml(s.charts) });
      chartFiles.push({
        name: `xl/drawings/_rels/drawing${drawingNo}.xml.rels`,
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relItems.join('')}</Relationships>`,
      });
      chartFiles.push({
        name: `xl/worksheets/_rels/sheet${si + 1}.xml.rels`,
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          `<Relationship Id="rId1" Type="${NS_R}/drawing" Target="../drawings/drawing${drawingNo}.xml"/></Relationships>`,
      });
      chartOverrides.push(`<Override PartName="/xl/drawings/drawing${drawingNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
    });

    const files = [
      {
        name: '[Content_Types].xml',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          sheets
            .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
            .join('') +
          chartOverrides.join('') +
          '</Types>',
      },
      {
        name: '_rels/.rels',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>',
      },
      {
        name: 'xl/workbook.xml',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          `<sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>` +
          (sheets.some((s) => s.printTitles)
            ? `<definedNames>${sheets.map((s, i) => (s.printTitles ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${esc(s.printTitles)}</definedName>` : '')).join('')}</definedNames>`
            : '') +
          '</workbook>',
      },
      {
        name: 'xl/_rels/workbook.xml.rels',
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          sheets
            .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
            .join('') +
          `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
          '</Relationships>',
      },
      { name: 'xl/styles.xml', data: styles.xml() },
      ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: s.xml() })),
      ...chartFiles,
    ];
    return zip(files);
  }

  return { addSheet, toBuffer };
}

module.exports = { createWorkbook, ref };
