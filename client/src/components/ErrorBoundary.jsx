import { Component } from 'react';
import { AlertOctagon, RotateCw, Home } from 'lucide-react';

// Kalau satu halaman error, tampilkan pesan ramah (bukan layar putih).
// Isian yang belum disimpan tetap aman karena tersimpan otomatis di browser.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, showDetail: false };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Halaman error:', error, info?.componentStack);
  }

  render() {
    const { error, showDetail } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="error-screen">
        <div className="error-card">
          <div className="error-icon"><AlertOctagon size={28} /></div>
          <h2>Halaman ini gagal ditampilkan</h2>
          <p>
            Terjadi kesalahan saat membuka halaman. Data di server tidak terpengaruh, dan isian yang belum
            disimpan tetap tersimpan di browser ini.
          </p>
          <div className="error-actions">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              <RotateCw size={16} /> Muat ulang halaman
            </button>
            <a className="btn btn-secondary" href="/">
              <Home size={16} /> Ke Dashboard
            </a>
          </div>
          <button type="button" className="link-btn" onClick={() => this.setState({ showDetail: !showDetail })}>
            {showDetail ? 'Sembunyikan detail teknis' : 'Lihat detail teknis (untuk admin)'}
          </button>
          {showDetail && <pre className="error-detail">{String(error?.stack || error?.message || error)}</pre>}
        </div>
      </div>
    );
  }
}
