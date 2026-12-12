// Tombol cepat di bawah isian tanggal: "Hari ini" / "Kemarin" (sering dipakai saat mengisi kertas kemarin pagi ini)
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function DateQuick({ value, onPick }) {
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const opts = [
    { label: 'Hari ini', v: ymd(today) },
    { label: 'Kemarin', v: ymd(yesterday) },
  ];
  return (
    <div className="date-quick" role="group" aria-label="Pilih tanggal cepat">
      {opts.map((o) => (
        <button key={o.label} type="button" className={`chip ${value === o.v ? 'active' : ''}`} onClick={() => onPick(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
