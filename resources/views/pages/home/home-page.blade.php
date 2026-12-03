<?php

use Illuminate\Support\Facades\File;
use Livewire\Attributes\Computed;
use Livewire\Component;

new class extends Component {
    #[Computed]
    public function data(): array
    {
        return File::json(config_path('data.json'));
    }
};
?>

<div wire:ignore x-data="siagaMap(@js($this->data))">
    <div id="map"></div>

    {{-- Di mobile panel ini menjadi bottom sheet (peek / half / full), di desktop menjadi panel melayang --}}
    <aside class="panel" id="panel" data-snap="half">
        <div class="grip" id="grip" aria-hidden="true"></div>
        <div class="p-head">
            <div class="logo"><i class="bi bi-broadcast-pin"></i></div>
            <div><h1>SiagaMap</h1><small>Provinsi Sumatera Barat</small></div>
            <span class="net" id="net" hidden><i class="bi bi-wifi-off me-1"></i>Offline</span>
            <button class="toggle" id="toggle" aria-label="Ciutkan atau perluas panel"><i class="bi bi-chevron-expand"></i></button>
        </div>
        <div class="p-body">
            <div class="stats">
                <div class="stat p"><span>Posko</span><b id="cPosko">0</b></div>
                <div class="stat r"><span>Zona rawan</span><b id="cRawan">0</b></div>
                <div class="stat c"><span>Pengungsi</span><b id="cCap">0</b></div>
            </div>
            <div class="tools">
                <button class="tool posko" id="toolPosko"><i class="bi bi-house-heart-fill"></i><span>Tandai posko<small>Klik di peta</small></span></button>
                <button class="tool rawan" id="toolRawan"><i class="bi bi-exclamation-triangle-fill"></i><span>Area rawan<small>Klik di peta</small></span></button>
            </div>
            <div class="search"><i class="bi bi-search"></i><input class="form-control" id="q" placeholder="Cari nama lokasi" aria-label="Cari lokasi"></div>
            <div class="tabs" id="tabs">
                <button class="tab on" data-f="all">Semua</button>
                <button class="tab" data-f="posko">Posko</button>
                <button class="tab" data-f="rawan">Zona rawan</button>
            </div>
            <div class="opts">
                <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="oLabel"><label class="form-check-label" for="oLabel">Label nama</label></div>
                <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="oRange"><label class="form-check-label" for="oRange">Jangkauan posko 1 km</label></div>
                <div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="oDrag"><label class="form-check-label" for="oDrag">Geser pin posko</label></div>
            </div>
            <div class="list" id="list"></div>
            <div class="p-foot">
                <button class="btn btn-outline-light" id="loc" style="flex:0 0 auto" aria-label="Lokasi saya"><i class="bi bi-geo-alt-fill"></i></button>
                <button class="btn btn-outline-light" id="fit"><i class="bi bi-arrows-fullscreen me-1"></i>Lihat semua</button>
                <button class="btn btn-outline-light" id="exp"><i class="bi bi-download me-1"></i>Ekspor GeoJSON</button>
            </div>
        </div>
    </aside>

    <div class="hint" id="hint"><i class="bi bi-cursor-fill"></i><span id="hintTxt"></span><button id="cancel" aria-label="Batal"><i class="bi bi-x"></i></button></div>

    <div class="legend">
        <div><i style="background:var(--posko)"></i>Posko</div>
        <div><i style="background:var(--low)"></i>Rawan rendah</div>
        <div><i style="background:var(--mid)"></i>Rawan sedang</div>
        <div><i style="background:var(--high)"></i>Rawan tinggi</div>
    </div>

    <nav class="tbar" id="bar" aria-label="Fitur analisis">
        <button data-a="tour" class="accent"><i class="bi bi-play-circle-fill"></i>Mode presentasi</button>
        <button data-a="alert" class="danger"><i class="bi bi-exclamation-octagon-fill"></i>Mode siaga</button>
        <span class="sep"></span>
        <button data-a="near"><i class="bi bi-signpost-split-fill"></i>Posko terdekat</button>
        <button data-a="gap"><i class="bi bi-bullseye"></i>Celah layanan</button>
        <button data-a="logi"><i class="bi bi-box-seam-fill"></i>Logistik</button>
        <button data-a="sim"><i class="bi bi-water"></i>Simulasi</button>
        <span class="sep"></span>
        <button data-l="gempa"><i class="bi bi-activity"></i>Gempa BMKG</button>
        <button data-l="lap"><i class="bi bi-megaphone-fill"></i>Laporan warga</button>
        <button data-l="ren"><i class="bi bi-people-fill"></i>Kelompok rentan</button>
        <button data-l="fas"><i class="bi bi-hospital-fill"></i>Fasilitas</button>
    </nav>

    <div id="siaga" role="alert" hidden><i class="bi bi-exclamation-octagon-fill"></i>
        <div><b>SIAGA TSUNAMI</b><span class="sim">SIMULASI</span><small>Gempa M 7,4 · perkiraan gelombang tiba dalam</small></div>
        <div class="timer" id="sTimer">25:00</div><button class="btn btn-sm btn-light fw-bold" id="sStop">Hentikan</button>
    </div>

    <div id="tour" hidden>
        <div class="tp"><div id="tP"></div></div><small id="tN"></small>
        <h3 id="tT"></h3>
        <p id="tD"></p>
        <div class="ta"><button id="tPause" aria-label="Jeda"><i class="bi bi-pause-fill"></i></button><button id="tNext" aria-label="Berikutnya"><i class="bi bi-skip-forward-fill"></i></button><button id="tStop">Berhenti</button></div>
    </div>

    <aside id="insight" aria-live="polite">
        <div class="ih"><h2 id="it"></h2><button class="btn-close btn-close-white" id="ix" aria-label="Tutup"></button></div>
        <div class="ib" id="ib"></div>
    </aside>
    <div id="toast" role="status"></div>

    <div class="modal fade" id="modal" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered">
            <form class="modal-content" id="form">
                <div class="modal-header border-0 pb-0">
                    <h5 class="modal-title fw-bold" id="mTitle"></h5>
                    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Tutup"></button>
                </div>
                <div class="modal-body">
                    <div class="mb-3"><label class="form-label" for="name">Nama lokasi</label><input class="form-control" id="name" required placeholder="Contoh: Posko Balai Kelurahan"></div>
                    <div id="fP" class="row g-2 mb-3">
                        <div class="col-6"><label class="form-label" for="cap">Kapasitas (orang)</label><input type="number" min="0" inputmode="numeric" class="form-control" id="cap" value="200"></div>
                        <div class="col-6"><label class="form-label" for="used">Terisi saat ini</label><input type="number" min="0" inputmode="numeric" class="form-control" id="used" value="0"></div>
                    </div>
                    <div id="fR">
                        <div class="row g-2 mb-3">
                            <div class="col-6"><label class="form-label" for="kind">Jenis bencana</label>
                                <select class="form-select" id="kind"><option>Banjir</option><option>Tsunami</option><option>Longsor</option><option>Karhutla</option><option>Gempa bumi</option><option>Abrasi</option></select></div>
                            <div class="col-6"><label class="form-label" for="level">Tingkat risiko</label>
                                <select class="form-select" id="level"><option value="low">Rendah</option><option value="mid" selected>Sedang</option><option value="high">Tinggi</option></select></div>
                        </div>
                        <div class="mb-3"><label class="form-label" for="radius">Radius zona: <span id="rv">500</span> m</label><input type="range" class="form-range" id="radius" min="100" max="5000" step="100" value="500"></div>
                    </div>
                    <div><label class="form-label" for="note">Catatan</label><textarea class="form-control" id="note" rows="2" placeholder="Opsional"></textarea></div>
                </div>
                <div class="modal-footer border-0 pt-0">
                    <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Batal</button>
                    <button class="btn btn-go px-4">Simpan lokasi</button>
                </div>
            </form>
        </div>
    </div>
</div>