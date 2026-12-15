// ---------------------------------------------------------------------------
// Import Laporan Excel -> database. Hanya kolom INPUT yang diambil dari Excel; semua angka otomatis
// (total, rendemen, M³, reeling, ratio, summary WIP, dst.) dihitung ulang dengan rumus aplikasi yang sama
// (produksiCalc.js / wipCalc.js), persis seperti kalau data diinput lewat halaman Input Produksi / Stok WIP.
//
// Aturan gabung per kolom input:
//   - Excel berisi angka berbeda      -> diganti angka Excel
//   - Excel kosong, database terisi   -> dikosongkan (laporan Excel = data final)
//   - Jumlah cycle / meja (mode count) -> hanya diisi bila Excel berisi angka (kosong = dibiarkan)
//   - Sel Excel berisi teks (mis. "42,,527") -> dibiarkan + peringatan
//   - Kolom yang tidak ada di Excel (Repair Kampung, Stok Awal Log, Output Press Dryer Core, dll.) -> dibiarkan
//   - Press Dryer Core Output ikut Input bila sebelumnya sama dengan Input (Excel hanya punya 1 angka)
//   - Lem Resin & Tepung: angka Excel = SETELAH koreksi gudang -> dipilih input mentah + gudang yang
//     menghasilkan angka Excel dengan rumus koreksi aplikasi (lihat planLem)
// ---------------------------------------------------------------------------
const { buildProduksiRecord, parseDec } = require('./produksiCalc');
const { buildWipRecord, allRowsOf, FB_SECTIONS, CORE_SECTIONS, PLYWOOD_WIP_SECTIONS } = require('./wipCalc');
const { SHIFTS } = require('./laporanExcel');

const TOL = 1e-6;
const numStr = (v) => String(Number(Number(v).toFixed(6)));
const getPath = (obj, path) => path.reduce((o, k) => (o == null ? undefined : o[k]), obj);
function setPath(obj, path, val) {
  let o = obj;
  for (let i = 0; i < path.length - 1; i++) {
    if (!o[path[i]] || typeof o[path[i]] !== 'object') o[path[i]] = {};
    o = o[path[i]];
  }
  o[path[path.length - 1]] = val;
}
const strOf = (v) => (v === null || v === undefined ? '' : String(v));
const fmtCell = (c) => c || '';
const bigJump = (oldNum, newNum) => oldNum > 0 && newNum > 0 && (newNum / oldNum >= 5 || newNum / oldNum <= 0.2);

// ---------------- data database ----------------
async function loadDbState(db, dates) {
  const [p, w] = await Promise.all([
    db.query(
      `SELECT DISTINCT ON (tanggal, shift) id, tanggal::text AS tanggal, shift, catatan, form_data, calculated_data,
              updated_at, updated_by_name, created_by_name
         FROM produksi_harian WHERE tanggal = ANY($1::date[])
        ORDER BY tanggal, shift, id DESC`,
      [dates]
    ),
    db.query(
      `SELECT DISTINCT ON (tanggal) id, tanggal::text AS tanggal, shift, catatan, wip_data, summary_data,
              updated_at, updated_by_name, created_by_name
         FROM wip_harian WHERE tanggal = ANY($1::date[])
        ORDER BY tanggal, id DESC`,
      [dates]
    ),
  ]);
  const state = {};
  dates.forEach((d) => { state[d] = { produksi: {}, wip: null }; });
  p.rows.forEach((r) => { if (state[r.tanggal]) state[r.tanggal].produksi[r.shift] = r; });
  w.rows.forEach((r) => { if (state[r.tanggal]) state[r.tanggal].wip = r; });
  return state;
}

const stamp = (rec) => (rec?.updated_at ? new Date(rec.updated_at).toISOString() : null);

// ---------------- produksi ----------------
function planProduksiShift(tanggal, shift, xShift, dbRec) {
  const target = `${tanggal}|${shift}`;
  const changes = [];
  const warnings = [];
  const oldForm = dbRec?.form_data || {};
  const pending = {}; // path string -> new value (untuk aturan Output Press Dryer Core)

  for (const v of xShift.values) {
    const { def } = v;
    const oldRaw = getPath(oldForm, def.path);
    const oldNum = parseDec(oldRaw);
    if (v.state === 'invalid') {
      warnings.push(`${v.cell}: "${v.raw}" bukan angka — ${def.label} tidak diubah${oldNum ? ` (tetap ${strOf(oldRaw)})` : ''}.`);
      continue;
    }
    let next;
    if (v.state === 'blank' || (def.mode === 'count' && v.value === 0)) {
      if (def.mode === 'count' || oldNum === 0) continue;
      next = '';
    } else {
      if (v.value === 0 && oldNum === 0) continue;
      if (Math.abs(v.value - oldNum) <= TOL && strOf(oldRaw).trim() !== '') continue;
      next = numStr(v.value);
    }
    const ch = {
      id: `${target}|${def.path.join('/')}`,
      path: def.path,
      label: def.label,
      section: def.section,
      old: strOf(oldRaw),
      new: next,
      cell: fmtCell(v.cell),
      formula: v.f || null,
      kind: next === '' ? 'hapus' : strOf(oldRaw).trim() === '' ? 'isi' : 'ubah',
    };
    if (bigJump(oldNum, parseDec(next))) ch.flag = 'besar';
    changes.push(ch);
    pending[def.path.join('/')] = { old: oldNum, next };
  }

  // Press Dryer Core Output ikut Input bila sebelumnya sama dengan Input
  for (const [p, info] of Object.entries(pending)) {
    if (!p.startsWith('pressDryerCore/')) continue;
    const key = p.split('/')[1];
    const outRaw = oldForm.pressDryerCoreOutput?.[key];
    if (Math.abs(parseDec(outRaw) - info.old) > TOL) continue;
    if (Math.abs(parseDec(outRaw) - parseDec(info.next)) <= TOL) continue;
    changes.push({
      id: `${target}|pressDryerCoreOutput/${key}`,
      path: ['pressDryerCoreOutput', key],
      label: `Press Dryer Core Output ${key.replace('core_', '').replace(/_/g, ' ')}`,
      section: '3–5. Press Dryer',
      old: strOf(outRaw),
      new: info.next,
      cell: '',
      kind: 'ikut',
      note: 'Excel hanya punya 1 angka Press Dryer Core; Output sebelumnya = Input, jadi ikut berubah.',
    });
  }
  return { changes, warnings };
}

// Lem Resin / Tepung (per hari, Shift A + B). Rumus koreksi aplikasi (detailExport.applyLemAdjust):
//   hasil_shift = round2(mentah_shift + (gudang − Σ mentah) / jumlah_shift)   (gudang = isian terakhir A/B)
function planLem(tanggal, xDay, recs, shifts) {
  const out = { changes: { 'SHIFT A': [], 'SHIFT B': [] }, warnings: [] };
  if (!shifts.length) return out;
  const round2 = (x) => Math.round(x * 100) / 100;
  const lemOf = (s) => recs[s]?.form_data?.pemakaianLem || {};
  for (const [key, gKey, title] of [['resin', 'gudangResin', 'Resin'], ['tepung', 'gudangTepung', 'Tepung']]) {
    const xs = {};
    let anyX = false;
    let invalid = false;
    for (const s of shifts) {
      const c = xDay.shifts[s].lem[key];
      if (c.state === 'invalid') invalid = true;
      xs[s] = c;
      if (c.state === 'num' && c.value) anyX = true;
    }
    if (invalid) { out.warnings.push(`Lem ${title}: ada sel berisi teks — Lem ${title} tidak diubah.`); continue; }
    const gCell = xDay.lem[key];
    const gHas = gCell.state === 'num' && gCell.value !== 0;
    const hasDbRaw = shifts.some((s) => strOf(lemOf(s)[key]).trim() !== '');
    const dbRaw = {};
    shifts.forEach((s) => { dbRaw[s] = parseDec(lemOf(s)[key]); });

    if (!anyX) {
      if (gHas) {
        out.warnings.push(`Lem ${title}: Excel mencatat ambil gudang ${numStr(gCell.value)} kg (${gCell.cell}) tetapi pemakaian per shift kosong — tidak diimport (kalau gudang diisi, aplikasi akan membagi ${numStr(gCell.value)} kg ke tiap shift).`);
        continue;
      }
      // Excel kosong sama sekali -> pemakaian dikosongkan bila database masih berisi
      shifts.forEach((s) => {
        for (const k of [key, gKey]) {
          const oldV = lemOf(s)[k];
          if (parseDec(oldV) === 0) continue;
          out.changes[s].push({
            id: `${tanggal}|${s}|pemakaianLem/${k}`, path: ['pemakaianLem', k],
            label: k === key ? `Lem ${title} — input mentah (kg)` : `Lem ${title} — ambil gudang per hari (kg)`,
            section: 'Plywood 1. Pemakaian Lem', old: strOf(oldV), new: '', cell: xs[s].cell, kind: 'hapus',
          });
        }
      });
      continue;
    }
    const target = {};
    shifts.forEach((s) => { target[s] = xs[s].state === 'num' ? xs[s].value : 0; });
    const sumTarget = shifts.reduce((a, s) => a + target[s], 0);
    if (gHas && Math.abs(gCell.value - sumTarget) > 0.05) {
      out.warnings.push(`Lem ${title}: di Excel jumlah pemakaian (${numStr(sumTarget)}) tidak sama dengan ambil gudang (${numStr(gCell.value)}, ${gCell.cell}) — Lem ${title} tidak diimport, mohon cek manual.`);
      continue;
    }
    const gx = gHas ? gCell.value : sumTarget;

    const corrected = (raw, g) => {
      const tot = shifts.reduce((a, s) => a + raw[s], 0);
      const res = {};
      shifts.forEach((s) => { res[s] = round2(raw[s] + (g - tot) / shifts.length); });
      return res;
    };
    const maxDiff = (res) => Math.max(...shifts.map((s) => Math.abs(res[s] - target[s])));

    let raw = null;
    let note = '';
    // 1) input mentah di database sudah menghasilkan angka Excel -> dibiarkan
    if (hasDbRaw && maxDiff(corrected(dbRaw, gx)) <= 0.011) raw = dbRaw;
    // 2) input mentah dari rumus Excel (mis. "=6780+3616.72-262.3" -> 10396.72) bila menghasilkan angka Excel
    if (!raw) {
      const fx = {};
      let ok = true;
      let rawLike = false;
      shifts.forEach((s) => {
        const v = xs[s].state === 'num' ? xs[s].rawFromFormula : 0;
        if (v === null || v === undefined) { ok = false; return; }
        fx[s] = v;
        if (Math.abs(v - target[s]) > 0.011) rawLike = true;
      });
      if (ok && rawLike && maxDiff(corrected(fx, gx)) <= 0.011) {
        raw = fx;
        note = `Input mentah sesuai rumus Excel (${shifts.map((s) => xs[s].f || '-').join(' | ')}); hasil setelah koreksi gudang = angka Excel.`;
      }
    }
    // 3) selisih hanya pembulatan pembagian koreksi di Excel (≤ 0,5 kg per shift) -> input mentah dibiarkan
    if (!raw && hasDbRaw && maxDiff(corrected(dbRaw, gx)) <= 0.5) {
      raw = dbRaw;
      const d = maxDiff(corrected(dbRaw, gx));
      if (d > 0.011) out.warnings.push(`Lem ${title}: hasil per shift beda ${numStr(Math.round(d * 100) / 100)} kg dari Excel karena pembulatan pembagian koreksi gudang di Excel (total sama) — input mentah dibiarkan.`);
    }
    // 4) sisanya: isi angka Excel (sudah termasuk koreksi) -> selisih gudang 0
    if (!raw) { raw = { ...target }; note = 'Diisi angka Excel (sudah termasuk koreksi gudang), jadi selisih gudang = 0.'; }

    shifts.forEach((s) => {
      const oldRaw = lemOf(s)[key];
      if (Math.abs(parseDec(oldRaw) - raw[s]) > TOL || (strOf(oldRaw).trim() === '' && raw[s] !== 0)) {
        out.changes[s].push({
          id: `${tanggal}|${s}|pemakaianLem/${key}`,
          path: ['pemakaianLem', key],
          label: `Lem ${title} — input mentah (kg)`,
          section: 'Plywood 1. Pemakaian Lem',
          old: strOf(oldRaw),
          new: raw[s] === 0 && strOf(oldRaw).trim() === '' ? '' : numStr(raw[s]),
          cell: xs[s].cell,
          formula: xs[s].f || null,
          kind: strOf(oldRaw).trim() === '' ? 'isi' : 'ubah',
          note: note || `Supaya hasil setelah koreksi gudang = ${numStr(target[s])} seperti Excel.`,
        });
      }
    });
    // Gudang: diperbarui di shift yang sudah menyimpannya; kalau belum ada di mana pun -> Shift A (atau shift pertama)
    const holders = shifts.filter((s) => strOf(lemOf(s)[gKey]).trim() !== '');
    const where = holders.length ? holders : [shifts[0]];
    where.forEach((s) => {
      const oldG = lemOf(s)[gKey];
      if (strOf(oldG).trim() !== '' && Math.abs(parseDec(oldG) - gx) <= 0.0001) return;
      out.changes[s].push({
        id: `${tanggal}|${s}|pemakaianLem/${gKey}`,
        path: ['pemakaianLem', gKey],
        label: `Lem ${title} — ambil gudang per hari (kg)`,
        section: 'Plywood 1. Pemakaian Lem',
        old: strOf(oldG),
        new: numStr(gx),
        cell: gCell.cell,
        formula: gCell.f || null,
        kind: strOf(oldG).trim() === '' ? 'isi' : 'ubah',
      });
    });
  }
  return out;
}

// ---------------- WIP ----------------
const WIP_TAB_TITLE = { fb: 'WIP F/B', core: 'WIP Core', plywood: 'WIP Plywood' };

function planWip(tanggal, xWip, dbRec) {
  const target = `${tanggal}|WIP`;
  const changes = [];
  const warnings = [];
  const old = dbRec?.wip_data || {};
  const consider = (tab, sec, row, field, info, cell, note) => {
    const oldRaw = old?.[tab]?.[row.key]?.[field];
    const oldNum = parseDec(oldRaw);
    if (info && info.state === 'invalid') {
      warnings.push(`${WIP_TAB_TITLE[tab]} ${cell}: "${info.raw}" bukan angka — ${row.label} tidak diubah.`);
      return;
    }
    const has = info && info.state === 'num';
    let next;
    if (!has || info.value === 0) {
      if (oldNum === 0) return;
      next = '';
    } else {
      if (Math.abs(info.value - oldNum) <= TOL && strOf(oldRaw).trim() !== '') return;
      next = numStr(info.value);
    }
    const ch = {
      id: `${target}|${tab}/${row.key}/${field}`,
      tab,
      key: row.key,
      field,
      label: `${WIP_TAB_TITLE[tab]} — ${sec.title} — ${row.label}${field === 'm3' ? ' (M³)' : ''}`,
      section: WIP_TAB_TITLE[tab],
      old: strOf(oldRaw),
      new: next,
      cell: cell || '',
      kind: next === '' ? 'hapus' : strOf(oldRaw).trim() === '' ? 'isi' : 'ubah',
    };
    if (note) ch.note = note;
    if (bigJump(oldNum, parseDec(next))) ch.flag = 'besar';
    changes.push(ch);
  };

  const tabs = [
    ['fb', xWip.fb, FB_SECTIONS],
    ['core', xWip.core, CORE_SECTIONS],
    ['plywood', xWip.plywood, PLYWOOD_WIP_SECTIONS.filter((s) => xWip.plywood?.sections?.has(s.prefix))],
  ];
  for (const [tab, x, sections] of tabs) {
    if (!x) continue;
    warnings.push(...(x.warnings || []));
    for (const sec of sections) {
      for (const row of allRowsOf(sec)) {
        const v = x.values[row.key];
        consider(tab, sec, row, 'pcs', v?.pcs || null, v?.cell, v?.note || (v?.summed ? 'Beberapa baris Excel dengan ketebalan sama dijumlah.' : undefined));
        if (row.manualM3) consider(tab, sec, row, 'm3', v?.m3 || null, v?.m3cell || '');
      }
    }
  }

  // Hanya pindah baris (total satu kelompok sama, mis. 0.40 <-> 0.50, Reguler <-> Kruing, Back <-> Kruing):
  // label baris di sheet WIP sering diketik ulang per hari, jadi ini tidak dicentang otomatis.
  const familyOf = (tab, key) => {
    if (tab === 'plywood') {
      const m = /^(wip_fb_gs|ply2|wip_core_gs)_/.exec(key);
      if (m) return m[1];
      return key.replace(/(kru_|mhn_)?(\d\d)$/, '$2');
    }
    if (tab === 'core') {
      const sec = CORE_SECTIONS.find((s) => allRowsOf(s).some((r) => r.key === key));
      const r = sec && allRowsOf(sec).find((x) => x.key === key);
      return r ? `${sec.no}|${r.t}|${/_mc(_|$)/.test(key)}` : key;
    }
    return key;
  };
  const fam = {};
  changes.filter((c) => c.field === 'pcs').forEach((c) => { (fam[`${c.tab}|${familyOf(c.tab, c.key)}`] ||= []).push(c); });
  Object.values(fam).forEach((list) => {
    if (list.length < 2) return;
    const sumOld = list.reduce((a, c) => a + parseDec(c.old), 0);
    const sumNew = list.reduce((a, c) => a + parseDec(c.new), 0);
    if (sumOld > 0 && Math.abs(sumOld - sumNew) <= TOL) {
      list.forEach((c) => {
        c.kind = 'pindah';
        c.defaultOff = true;
        c.note = 'Total kelompok sama — hanya beda baris/label di sheet WIP Excel (mis. 0.40 vs 0.50, Reguler vs Kruing). Periksa dulu; tidak dicentang otomatis.';
      });
    }
  });
  return { changes, warnings };
}

// ---------------- rencana per tanggal ----------------
// opts.selectedTargets (Set) dipakai saat simpan: shift yang belum ada di database hanya dianggap ada
// kalau ikut dipilih (penting untuk pembagian koreksi Lem).
function buildPlan(parsed, dbState, dates, opts = {}) {
  const days = [];
  for (const tanggal of dates) {
    const x = parsed.days[tanggal];
    const db = dbState[tanggal] || { produksi: {}, wip: null };
    if (!x) continue;
    const day = { tanggal, targets: [], warnings: [] };

    if (x.produksi) {
      const shiftPlans = {};
      const willExist = SHIFTS.filter((s) => {
        if (db.produksi[s]) return true;
        if (!x.produksi.shifts[s].hasData) return false;
        return opts.selectedTargets ? opts.selectedTargets.has(`${tanggal}|${s}`) : true;
      });
      for (const s of SHIFTS) {
        if (!db.produksi[s] && !x.produksi.shifts[s].hasData) continue;
        shiftPlans[s] = planProduksiShift(tanggal, s, x.produksi.shifts[s], db.produksi[s] || null);
      }
      const lem = planLem(tanggal, x.produksi, db.produksi, willExist);
      day.warnings.push(...lem.warnings);
      for (const s of SHIFTS) {
        if (!shiftPlans[s]) continue;
        const rec = db.produksi[s] || null;
        day.targets.push({
          key: `${tanggal}|${s}`,
          type: 'produksi',
          tanggal,
          shift: s,
          exists: !!rec,
          recordId: rec?.id || null,
          baseUpdatedAt: stamp(rec),
          updatedBy: rec?.updated_by_name || rec?.created_by_name || null,
          excelHasData: x.produksi.shifts[s].hasData,
          changes: [...shiftPlans[s].changes, ...lem.changes[s]],
          warnings: shiftPlans[s].warnings,
        });
      }
    }

    const wipAvailable = x.wip.fb || x.wip.core || x.wip.plywood;
    if (wipAvailable && (db.wip || x.wipHasData)) {
      const plan = planWip(tanggal, x.wip, db.wip || null);
      const missing = [];
      if (!x.wip.fb) missing.push('WIP F/B');
      if (!x.wip.core) missing.push('WIP Core');
      if (!x.wip.plywood) missing.push('WIP Plywood');
      if (missing.length) plan.warnings.unshift(`${missing.join(' & ')} tidak ada di Excel untuk tanggal ini — bagian itu dibiarkan.`);
      day.targets.push({
        key: `${tanggal}|WIP`,
        type: 'wip',
        tanggal,
        shift: 'HARIAN',
        exists: !!db.wip,
        recordId: db.wip?.id || null,
        baseUpdatedAt: stamp(db.wip),
        updatedBy: db.wip?.updated_by_name || db.wip?.created_by_name || null,
        excelHasData: x.wipHasData,
        changes: plan.changes,
        warnings: plan.warnings,
      });
    }
    days.push(day);
  }
  return days;
}

// ---------------- simpan ----------------
function applyProduksiChanges(rec, changes) {
  const form = JSON.parse(JSON.stringify(rec?.form_data || {}));
  changes.forEach((c) => setPath(form, c.path, c.new));
  return buildProduksiRecord(form);
}

function applyWipChanges(rec, changes) {
  const data = JSON.parse(JSON.stringify(rec?.wip_data || {}));
  changes.forEach((c) => {
    data[c.tab] = data[c.tab] || {};
    const e = data[c.tab][c.key] || { pcs: '', m3: '', keterangan: '' };
    data[c.tab][c.key] = { pcs: '', m3: '', keterangan: '', ...e, [c.field]: c.new };
  });
  return buildWipRecord(data);
}

// selection: { targets: [targetKey], exclude: [changeId], expect: { targetKey: baseUpdatedAt|null } }
// actor: { id, name }. db = client pg yang SUDAH dalam transaksi (BEGIN) — commit/rollback oleh pemanggil.
async function applySelection(db, parsed, selection, actor) {
  const targets = new Set(selection.targets || []);
  const exclude = new Set(selection.exclude || []);
  const dates = [...new Set([...targets].map((k) => k.split('|')[0]))].sort();
  const results = [];
  if (!dates.length) return results;

  // kunci baris yang akan diubah supaya tidak bentrok dengan simpan dari halaman lain
  await db.query('SELECT id FROM produksi_harian WHERE tanggal = ANY($1::date[]) FOR UPDATE', [dates]);
  await db.query('SELECT id FROM wip_harian WHERE tanggal = ANY($1::date[]) FOR UPDATE', [dates]);
  const state = await loadDbState(db, dates);
  const plan = buildPlan(parsed, state, dates, { selectedTargets: targets });

  for (const day of plan) {
    for (const t of day.targets) {
      if (!targets.has(t.key)) continue;
      const expected = selection.expect ? selection.expect[t.key] : undefined;
      if (expected !== undefined && (expected || null) !== (t.baseUpdatedAt || null)) {
        results.push({ key: t.key, status: 'conflict', message: 'Data ini berubah sejak pratinjau dibuat — buat pratinjau ulang.' });
        continue;
      }
      const chosen = t.changes.filter((c) => !exclude.has(c.id));
      if (!chosen.length) { results.push({ key: t.key, status: 'skip', message: 'Tidak ada perubahan yang dipilih.' }); continue; }

      if (t.type === 'produksi') {
        const rec = state[t.tanggal].produksi[t.shift] || null;
        const { formData, calculated } = applyProduksiChanges(rec, chosen);
        let r;
        if (rec) {
          r = await db.query(
            `UPDATE produksi_harian SET form_data = $1::jsonb, calculated_data = $2::jsonb, updated_at = NOW(),
                    updated_by = $3, updated_by_name = $4
              WHERE id = $5 RETURNING id`,
            [JSON.stringify(formData), JSON.stringify(calculated), actor.id, actor.name, rec.id]
          );
        } else {
          r = await db.query(
            `INSERT INTO produksi_harian (tanggal, shift, catatan, form_data, calculated_data, created_by, created_by_name, updated_by, updated_by_name)
             VALUES ($1, $2, NULL, $3::jsonb, $4::jsonb, $5, $6, $5, $6) RETURNING id`,
            [t.tanggal, t.shift, JSON.stringify(formData), JSON.stringify(calculated), actor.id, actor.name]
          );
        }
        results.push({ key: t.key, status: rec ? 'updated' : 'created', id: r.rows[0].id, changes: chosen.length });
      } else {
        const rec = state[t.tanggal].wip;
        const { wipData, summary } = applyWipChanges(rec, chosen);
        let r;
        if (rec) {
          r = await db.query(
            `UPDATE wip_harian SET wip_data = $1::jsonb, summary_data = $2::jsonb, updated_at = NOW(),
                    updated_by = $3, updated_by_name = $4
              WHERE id = $5 RETURNING id`,
            [JSON.stringify(wipData), JSON.stringify(summary), actor.id, actor.name, rec.id]
          );
        } else {
          // sama dengan createOrUpdateWip: shift 'HARIAN', fallback 'SHIFT B' bila kolom shift dibatasi
          const ins = (shiftValue) => db.query(
            `INSERT INTO wip_harian (tanggal, shift, catatan, wip_data, summary_data, created_by, created_by_name, updated_by, updated_by_name)
             VALUES ($1, $2, NULL, $3::jsonb, $4::jsonb, $5, $6, $5, $6) RETURNING id`,
            [t.tanggal, shiftValue, JSON.stringify(wipData), JSON.stringify(summary), actor.id, actor.name]
          );
          await db.query('SAVEPOINT wip_ins');
          try {
            r = await ins('HARIAN');
          } catch (err) {
            if (!['23514', '22001', '22P02'].includes(err.code)) throw err;
            await db.query('ROLLBACK TO SAVEPOINT wip_ins');
            r = await ins('SHIFT B');
          }
        }
        results.push({ key: t.key, status: rec ? 'updated' : 'created', id: r.rows[0].id, changes: chosen.length });
      }
    }
  }
  return results;
}

module.exports = { loadDbState, buildPlan, applySelection, applyProduksiChanges, applyWipChanges };
