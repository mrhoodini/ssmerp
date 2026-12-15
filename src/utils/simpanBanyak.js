// Dipakai saat menyimpan banyak baris dalam satu transaksi (edit per tanggal Stok Plywood / Veneer / Log).
// Tolak = isian ditolak dengan pesan untuk user: lempar ini -> ROLLBACK -> jawaban dengan status & body tersebut.
class Tolak extends Error {
  constructor(status, body) {
    super(body.message);
    this.status = status;
    this.body = body;
  }
}

// Waktu (Date / teks ISO / null) -> milidetik, untuk membandingkan "updated_at saat dibuka" dengan yang di database
const waktuMs = (v) => (v ? new Date(v).getTime() : 0);

module.exports = { Tolak, waktuMs };
