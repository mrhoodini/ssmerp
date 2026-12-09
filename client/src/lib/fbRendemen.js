// Rendemen F/B — Excel baris 132 (semua dalam M³):
//   Packing F/B ÷ ((Input Rotary − Log Ø Besar) + (WIP Log × Rend. Reeling × Rend. Depan × Rend. Jadi)
//                  + (WIP F/B Green × Rend. Depan))
// Untuk gabungan beberapa shift/hari: jumlahkan dulu tiap komponen, baru dihitung.
export function fbRendemen({ packing, rotary, logBesar, wipLog, reeling, green }) {
  const base = rotary - logBesar;
  if (!(base > 0)) return { num: packing, den: 0 };
  const rReeling = rotary > 0 ? reeling / rotary : 0;
  const rDepan = reeling > 0 ? packing / reeling : 0;
  const rJadi = rotary - wipLog > 0 ? packing / (rotary - wipLog) : 0;
  return { num: packing, den: base + wipLog * rReeling * rDepan * rJadi + green * rDepan };
}
