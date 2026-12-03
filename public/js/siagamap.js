document.addEventListener('alpine:init', () => {
  Alpine.data('siagaMap', (initial) => {
    const cleanups = [];

    return {
      init() {
        const KEY = 'siagamap-padang-v2';
        const COL = { low: '#ffc24a', mid: '#ff8a3d', high: '#ff4d5e', posko: '#2ee6a6' };
        const LVL = { low: 'Rendah', mid: 'Sedang', high: 'Tinggi' };
        const KIC = { 'Banjir': 'bi-water', 'Tsunami': 'bi-tsunami', 'Longsor': 'bi-triangle-fill', 'Karhutla': 'bi-fire', 'Gempa bumi': 'bi-activity', 'Abrasi': 'bi-moisture' };
        const $ = id => document.getElementById(id);
        const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const listen = (t, e, f, o) => { t.addEventListener(e, f, o); cleanups.push(() => t.removeEventListener(e, f, o)); };
        const num = n => n.toLocaleString('id-ID');
        const isMobile = () => innerWidth < 768;
        const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
        const buzz = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

        const DB = JSON.parse(JSON.stringify(initial));
        let items = [], layers = {}, mode = null, pending = null, filter = 'all', query = '', selId = null;
        try { items = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) {}
        if (!items.length) items = JSON.parse(JSON.stringify(DB.items));

        const panel = $('panel');
        const card = $('insight');

        /* ===== Bottom sheet (mobile) dan panel ciut (desktop) ===== */
        const SNAPS = ['peek', 'half', 'full'];
        const snap = () => panel.dataset.snap || 'half';
        function syncSheet() {
          requestAnimationFrame(() => {
            document.documentElement.style.setProperty('--sheet-h', (isMobile() ? panel.offsetHeight : 0) + 'px');
          });
        }
        function setSnap(s) {
          if (!isMobile()) return;
          panel.dataset.snap = s;
          panel.classList.remove('min');
          setTimeout(syncSheet, 380);
          syncSheet();
        }
        function togglePanel() {
          if (isMobile()) setSnap(snap() === 'peek' ? 'half' : 'peek');
          else panel.classList.toggle('min');
        }
        if (isMobile()) panel.dataset.snap = 'half';
        listen(window, 'resize', () => {
          if (isMobile()) { panel.dataset.snap = panel.dataset.snap || 'half'; panel.classList.remove('min'); }
          syncSheet();
        });
        syncSheet();

        // geser kepala/grip panel di mobile; ketuk untuk buka-tutup
        let sheetDrag = null;
        [$('grip'), panel.querySelector('.p-head')].forEach(el => {
          if (!el) return;
          el.addEventListener('pointerdown', e => {
            if (!isMobile()) return;
            sheetDrag = { y: e.clientY, dy: 0, moved: false };
            try { el.setPointerCapture(e.pointerId); } catch (_) {}
          });
          el.addEventListener('pointermove', e => {
            if (!sheetDrag) return;
            sheetDrag.dy = e.clientY - sheetDrag.y;
            if (Math.abs(sheetDrag.dy) > 6) sheetDrag.moved = true;
            if (sheetDrag.moved) {
              panel.style.transition = 'none';
              panel.style.transform = `translateY(${Math.max(-24, Math.min(sheetDrag.dy, 220))}px)`;
            }
          });
          const end = e => {
            if (!sheetDrag) return;
            const { dy, moved } = sheetDrag; sheetDrag = null;
            panel.style.transition = ''; panel.style.transform = '';
            if (!moved) { if (e.type === 'pointerup') togglePanel(); return; }
            let i = SNAPS.indexOf(snap());
            if (dy < -40) i = Math.min(SNAPS.length - 1, i + 1);
            else if (dy > 40) i = Math.max(0, i - 1);
            setSnap(SNAPS[i]);
          };
          el.addEventListener('pointerup', end);
          el.addEventListener('pointercancel', end);
        });

        function select(id) {
          selId = id;
          document.querySelectorAll('.item').forEach(e => e.classList.toggle('sel', e.dataset.id == id));
          const el = document.querySelector('.item[data-id="' + id + '"]');
          if (el) el.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
        }
        let tt;
        function toast(m) {
          const t = $('toast');
          t.textContent = m; t.classList.add('show');
          clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2600);
        }
        const save = () => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch (e) {} };

        // angka statistik naik/turun dengan halus
        function tween(el, to, suffix = '') {
          const from = +el.dataset.v || 0;
          el.dataset.v = to;
          cancelAnimationFrame(el._r);
          if (reduceMotion || from === to) { el.innerHTML = num(to) + suffix; return; }
          const t0 = performance.now();
          const step = t => {
            const k = Math.min(1, (t - t0) / 480), e = 1 - Math.pow(1 - k, 3);
            el.innerHTML = num(Math.round(from + (to - from) * e)) + suffix;
            if (k < 1) el._r = requestAnimationFrame(step);
          };
          el._r = requestAnimationFrame(step);
        }

        // padding peta agar objek tidak tertutup panel
        const pads = (right = 60, top = 80) => isMobile()
          ? { paddingTopLeft: [40, top], paddingBottomRight: [40, (card.classList.contains('show') ? innerHeight * .5 : panel.offsetHeight) + 30] }
          : { paddingTopLeft: [(panel.classList.contains('min') ? 40 : 420), top], paddingBottomRight: [right, 50] };

        /* ===== PETA ===== */
        const map = L.map('map', { zoomControl: false }).setView([-0.9492, 100.3543], 12);
        L.control.zoom({ position: 'bottomright' }).addTo(map);
        const esri = p => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${p}/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19, attribution: 'Tiles &copy; Esri' });
        const ATTR = '&copy; <a href="https://openfreemap.org">OpenFreeMap</a> &copy; OpenMapTiles &copy; OpenStreetMap';
        const vec = n => { try { return L.maplibreGL({ style: 'https://tiles.openfreemap.org/styles/' + n, attribution: ATTR }); } catch (e) { return null; } };
        const base = {};
        if (window.maplibregl && L.maplibreGL) {
          const lib = vec('liberty'), bri = vec('bright'), pos = vec('positron');
          if (lib) base['Liberty (detail)'] = lib;
          if (bri) base['Bright (cerah)'] = bri;
          if (pos) base['Positron (bersih)'] = pos;
        }
        base['Peta jalan Esri'] = esri('World_Street_Map');
        base['Humanitarian'] = L.tileLayer('https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap, HOT' });
        base['Topografi'] = esri('World_Topo_Map');
        base['Satelit'] = esri('World_Imagery');
        base['Gelap'] = L.layerGroup([esri('Canvas/World_Dark_Gray_Base'), esri('Canvas/World_Dark_Gray_Reference')]);
        (base['Liberty (detail)'] || base['Peta jalan Esri']).addTo(map);
        const layersCtl = L.control.layers(base, null, { position: 'topright' }).addTo(map);
        const layersHost = document.createElement('div');
        layersHost.className = 'layers-host';
        layersHost.appendChild(layersCtl.getContainer());
        document.body.appendChild(layersHost);
        cleanups.push(() => layersHost.remove());
        const group = L.layerGroup().addTo(map);

        const pinIcon = () => L.divIcon({ className: '', html: '<div class="pin"><i class="bi bi-house-heart-fill"></i></div>', iconSize: [38, 38], iconAnchor: [19, 19], popupAnchor: [0, -22] });
        const pct = it => it.cap ? Math.min(100, Math.round(it.used / it.cap * 100)) : 0;
        const stat = it => { const p = pct(it); return p >= 95 ? ['Penuh', '#ff4d5e'] : p >= 70 ? ['Hampir penuh', '#ffc24a'] : ['Tersedia', '#2ee6a6']; };

        function popup(it) {
          if (it.type === 'posko') {
            const [s, c] = stat(it);
            return `<strong>${esc(it.name)}</strong><br><span style="color:${c};font-weight:700">${s}</span> · ${it.used}/${it.cap} orang (${pct(it)}%)${stepper(it)}${it.note ? `<br><span class="text-secondary">${esc(it.note)}</span>` : ''}`;
          }
          return `<strong>${esc(it.name)}</strong><br>${esc(it.kind)} · Risiko <span style="color:${COL[it.level]};font-weight:700">${LVL[it.level]}</span> · radius ${it.radius} m${it.note ? `<br><span class="text-secondary">${esc(it.note)}</span>` : ''}`;
        }
        function visible() {
          return items.filter(i => (filter === 'all' || i.type === filter) && i.name.toLowerCase().includes(query));
        }

        function render() {
          group.clearLayers(); layers = {};
          const vis = visible();
          vis.forEach(it => {
            let l;
            if (it.type === 'posko') {
              l = L.marker([it.lat, it.lng], { icon: pinIcon(), draggable: $('oDrag').checked });
              l.on('dragend', () => {
                const p = l.getLatLng();
                it.lat = p.lat; it.lng = p.lng; save(); render();
                toast('Posisi ' + it.name + ' dipindahkan');
              });
              if ($('oRange').checked) L.circle([it.lat, it.lng], { radius: 1000, color: COL.posko, weight: 2, dashArray: '4 6', fillColor: COL.posko, fillOpacity: .1, interactive: false }).addTo(group);
            } else {
              const c = COL[it.level], st = { color: c, weight: 3, fillColor: c, fillOpacity: .3 };
              l = L.circle([it.lat, it.lng], { radius: it.radius, ...st });
              l.on('mouseover', () => l.setStyle({ weight: 5, fillOpacity: .55 }));
              l.on('mouseout', () => l.setStyle(st));
            }
            const lab = $('oLabel').checked;
            l.bindPopup(popup(it), { autoPanPaddingTopLeft: [20, 90], autoPanPaddingBottomRight: [20, isMobile() ? panel.offsetHeight + 20 : 20] })
              .bindTooltip(esc(it.name), { permanent: lab, sticky: !lab && it.type !== 'posko', direction: 'top', className: 'lbl', offset: it.type === 'posko' ? [0, -20] : [0, 0] });
            l.on('click', () => select(it.id));
            l.addTo(group);
            layers[it.id] = l;
          });
          const P = items.filter(i => i.type === 'posko');
          tween($('cPosko'), P.length);
          tween($('cRawan'), items.length - P.length);
          const used = P.reduce((a, b) => a + (b.used || 0), 0), cap = P.reduce((a, b) => a + (b.cap || 0), 0);
          tween($('cCap'), used, '<small style="font-size:.7rem;color:var(--muted);font-weight:600"> / ' + num(cap) + '</small>');

          const list = $('list');
          list.innerHTML = vis.length ? '' : '<p class="text-center small mt-4 px-3" style="color:var(--muted)">Tidak ada lokasi. Pilih alat di atas lalu klik peta untuk mulai menandai.</p>';
          vis.forEach(it => {
            const d = document.createElement('div');
            d.className = 'item' + (it.id === selId ? ' sel' : '');
            d.tabIndex = 0; d.dataset.id = it.id; d.setAttribute('role', 'button');
            let ic, body;
            if (it.type === 'posko') {
              const [s, c] = stat(it);
              ic = `<div class="ic" style="background:rgba(46,230,166,.15);color:${COL.posko}"><i class="bi bi-house-heart-fill"></i></div>`;
              body = `<div class="t">${esc(it.name)}</div><div class="s">${it.used}/${it.cap} orang<span class="badge-s" style="background:${c}22;color:${c}">${s}</span></div><div class="bar"><div style="width:${pct(it)}%;background:${c}"></div></div>${stepper(it)}`;
            } else {
              const c = COL[it.level];
              ic = `<div class="ic" style="background:${c}26;color:${c}"><i class="bi ${KIC[it.kind] || 'bi-exclamation-triangle-fill'}"></i></div>`;
              body = `<div class="t">${esc(it.name)}</div><div class="s">${esc(it.kind)}<span class="badge-s" style="background:${c}22;color:${c}">Risiko ${LVL[it.level]}</span></div>`;
            }
            d.innerHTML = `${ic}<div class="grow">${body}</div><button class="del" aria-label="Hapus ${esc(it.name)}"><i class="bi bi-trash3"></i></button>`;
            const go = () => {
              select(it.id);
              if (isMobile()) setSnap('peek');
              map.flyTo([it.lat, it.lng], it.type === 'posko' ? 16 : 14, { duration: 1.1 });
              setTimeout(() => layers[it.id] && layers[it.id].openPopup(), 1200);
            };
            d.onclick = go;
            d.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
            d.querySelector('.del').onclick = e => {
              e.stopPropagation();
              if (confirm('Hapus "' + it.name + '"?')) { items = items.filter(x => x.id !== it.id); save(); render(); }
            };
            list.appendChild(d);
          });
        }

        function setMode(m) {
          mode = m;
          $('toolPosko').classList.toggle('active', m === 'posko');
          $('toolRawan').classList.toggle('active', m === 'rawan');
          $('hint').classList.toggle('show', !!m);
          $('map').classList.toggle('crosshair', !!m);
          document.querySelector('#bar [data-a=near]').classList.toggle('on', m === 'near');
          if (m) {
            $('hintTxt').textContent = { posko: 'Klik lokasi posko di peta', rawan: 'Klik pusat area rawan di peta', near: 'Klik lokasi warga untuk mencari posko terdekat' }[m];
            if (isMobile()) setSnap('peek'); // beri ruang agar peta bisa disentuh
          }
        }
        $('toolPosko').onclick = () => setMode(mode === 'posko' ? null : 'posko');
        $('toolRawan').onclick = () => setMode(mode === 'rawan' ? null : 'rawan');
        $('cancel').onclick = () => setMode(null);
        $('q').oninput = e => { query = e.target.value.trim().toLowerCase(); render(); };
        $('tabs').onclick = e => {
          const b = e.target.closest('.tab'); if (!b) return;
          filter = b.dataset.f;
          document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t === b));
          render();
        };
        $('radius').oninput = e => $('rv').textContent = e.target.value;
        $('toggle').onclick = e => { if (!isMobile()) { e.stopPropagation(); togglePanel(); } };
        $('fit').onclick = () => {
          const b = L.featureGroup(group.getLayers()).getBounds();
          if (b.isValid()) map.flyToBounds(b, { ...pads(60, 80), maxZoom: 16 });
          if (isMobile()) setSnap('peek');
        };
        $('exp').onclick = () => {
          const gj = { type: 'FeatureCollection', features: items.map(i => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [i.lng, i.lat] }, properties: { ...i } })) };
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([JSON.stringify(gj, null, 2)], { type: 'application/geo+json' }));
          a.download = 'siagamap-padang.geojson'; a.click(); URL.revokeObjectURL(a.href);
        };

        const modal = new bootstrap.Modal($('modal'));
        map.on('click', e => {
          if (mode === 'near') { nearest(e.latlng); return; }
          if (!mode) return;
          pending = { type: mode, lat: e.latlng.lat, lng: e.latlng.lng };
          $('mTitle').textContent = mode === 'posko' ? 'Tambah posko bencana' : 'Tambah area rawan bencana';
          $('fP').hidden = mode !== 'posko';
          $('fR').hidden = mode !== 'rawan';
          $('form').reset(); $('rv').textContent = 500;
          modal.show();
          setTimeout(() => $('name').focus(), 300);
        });
        $('form').onsubmit = e => {
          e.preventDefault();
          const it = { id: Date.now(), ...pending, name: $('name').value.trim(), note: $('note').value.trim() };
          if (it.type === 'posko') { it.cap = +$('cap').value || 0; it.used = Math.min(+$('used').value || 0, it.cap); }
          else { it.kind = $('kind').value; it.level = $('level').value; it.radius = +$('radius').value; }
          items.push(it); save(); render(); modal.hide(); setMode(null);
          toast((it.type === 'posko' ? 'Posko ' : 'Zona ') + it.name + ' disimpan');
        };

        /* ===== FITUR ANALISIS ===== */
        const FAS = { 'RS': ['#ff4d5e', 'bi-hospital-fill'], 'Sekolah': ['#5b8cff', 'bi-mortarboard-fill'], 'Masjid': ['#2ee6a6', 'bi-moon-stars-fill'], 'Titik kumpul': ['#ffc24a', 'bi-flag-fill'] };
        const fmt = m => m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m';
        const dot = (c, i) => L.divIcon({ className: '', html: `<div class="mk" style="background:${c}"><i class="bi ${i}"></i></div>`, iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14] });
        const G = { gempa: L.layerGroup(), lap: L.layerGroup(), ren: L.layerGroup(), fas: L.layerGroup() };
        const inZone = ll => items.filter(i => i.type === 'rawan' && map.distance(ll, [i.lat, i.lng]) <= i.radius);
        const rowFly = (lat, lng, z, html) => `<div class="rw" data-fly="${lat},${lng},${z}">${html}</div>`;
        const ico = (c, i) => `<div class="ic" style="background:${c}26;color:${c}"><i class="bi ${i}"></i></div>`;
        const simL = L.layerGroup().addTo(map);

        function openCard(t, h, keep) {
          if (!keep) simL.clearLayers();
          $('it').textContent = t; $('ib').innerHTML = h;
          card.classList.add('show'); document.body.classList.add('card-open');
        }
        function closeCard() {
          simL.clearLayers(); card.classList.remove('show');
          document.body.classList.remove('card-open');
          if (mode === 'near') setMode(null);
        }
        $('ix').onclick = closeCard;

        function drawAll() {
          Object.values(G).forEach(g => g.clearLayers());
          DB.gempa.forEach(g => L.circleMarker([g.lat, g.lng], { radius: 6 + g.mag * 2.2, color: '#fff', weight: 2, fillColor: g.tsunami ? '#ff4d5e' : '#a78bfa', fillOpacity: .85 })
            .bindPopup(`<strong>M ${g.mag}</strong> · ${g.depth} km<br>${esc(g.place)}<br>${esc(g.time)}${g.tsunami ? '<br><b style="color:#ff8a94">Berpotensi tsunami</b>' : ''}`).addTo(G.gempa));
          DB.laporan.forEach(l => L.marker([l.lat, l.lng], { icon: dot(l.status === 'valid' ? '#2ee6a6' : '#ff8a3d', 'bi-megaphone-fill') })
            .bindPopup(`<strong>${esc(l.jenis)}</strong> · ${l.status === 'valid' ? 'Terverifikasi' : 'Menunggu verifikasi'}<br>${esc(l.desc)}<br>${esc(l.waktu)}`).addTo(G.lap));
          DB.rentan.forEach(r => L.marker([r.lat, r.lng], { icon: dot('#c084fc', 'bi-people-fill') })
            .bindPopup(`<strong>${esc(r.nama)}</strong><br>${esc(r.kat)} · ${r.jumlah} orang${inZone([r.lat, r.lng]).length ? '<br><b style="color:#ff8a94">Berada di zona rawan</b>' : ''}`).addTo(G.ren));
          DB.fasilitas.forEach(f => {
            const x = FAS[f.tipe] || ['#999', 'bi-geo-alt-fill'];
            L.marker([f.lat, f.lng], { icon: dot(x[0], x[1]) }).bindPopup(`<strong>${esc(f.nama)}</strong><br>${esc(f.tipe)}`).addTo(G.fas);
          });
        }

        /* 1. Posko terdekat + rute */
        let routeL = L.layerGroup().addTo(map), wantNear = false;
        const locBtn = '<button class="btn btn-sm btn-outline-light w-100 mt-2" id="useLoc"><i class="bi bi-geo-alt-fill me-1"></i>Pakai lokasi saya</button>';
        async function nearest(ll) {
          setMode(null); routeL.clearLayers();
          L.marker(ll, { icon: dot('#5b8cff', 'bi-person-fill') }).addTo(routeL);
          const P = items.filter(i => i.type === 'posko').map(p => ({ p, d: map.distance(ll, [p.lat, p.lng]) })).sort((a, b) => a.d - b.d).filter(x => pct(x.p) < 95);
          if (!P.length) { openCard('Posko terdekat', '<div class="warn">Belum ada posko yang tersedia.</div>'); return; }
          const b = P[0], z = inZone(ll);
          let line = L.polyline([ll, [b.p.lat, b.p.lng]], { color: '#5b8cff', weight: 5, dashArray: '8 8' }).addTo(routeL), m = b.d, real = false;
          openCard('Posko terdekat', '<div style="color:var(--muted)">Mencari rute…</div>');
          try {
            const ac = new AbortController(); setTimeout(() => ac.abort(), 4000);
            const j = await (await fetch(`https://router.project-osrm.org/route/v1/foot/${ll.lng},${ll.lat};${b.p.lng},${b.p.lat}?overview=full&geometries=geojson`, { signal: ac.signal })).json();
            if (j.routes && j.routes[0]) {
              routeL.removeLayer(line);
              line = L.geoJSON(j.routes[0].geometry, { style: { color: '#5b8cff', weight: 6 } }).addTo(routeL);
              m = j.routes[0].distance; real = true;
            }
          } catch (e) {}
          map.flyToBounds(line.getBounds(), pads(380, 90));
          const [s, c] = stat(b.p), min = Math.max(1, Math.round(m / 80));
          openCard('Posko terdekat',
            (z.length ? `<div class="warn"><b>Lokasi ini berada di zona rawan</b><br>${z.map(x => esc(x.kind) + ' (risiko ' + LVL[x.level] + ')').join(', ')}. Segera menuju posko.</div>` : '<div class="ok">Lokasi ini di luar zona rawan yang tercatat.</div>') +
            rowFly(b.p.lat, b.p.lng, 16, ico('#2ee6a6', 'bi-house-heart-fill') + `<div><b>${esc(b.p.name)}</b><br>${fmt(m)} · ± ${min} menit jalan kaki<br><span style="color:${c};font-weight:700">${s}</span> · ${b.p.used}/${b.p.cap} orang</div>`) +
            `<div style="color:var(--muted);font-size:.7rem;margin:.3rem 0 .6rem">${real ? 'Rute mengikuti jalan (perkiraan).' : 'Garis lurus, rute jalan tidak tersedia saat ini.'}</div>` +
            (P.length > 1 ? '<b>Alternatif</b>' + P.slice(1, 3).map(x => rowFly(x.p.lat, x.p.lng, 16, ico('#8c9db5', 'bi-house-fill') + `<div>${esc(x.p.name)}<br><span style="color:var(--muted)">${fmt(x.d)} · ${pct(x.p)}% terisi</span></div>`)).join('') : '') + locBtn);
        }

        /* 2. Celah layanan */
        function cardGap() {
          const P = items.filter(i => i.type === 'posko');
          const rows = items.filter(i => i.type === 'rawan').map(z => {
            let best = null, bd = 1e12;
            P.forEach(p => { const d = map.distance([z.lat, z.lng], [p.lat, p.lng]) - z.radius; if (d < bd) { bd = d; best = p; } });
            return { z, best, gap: Math.max(0, bd) };
          });
          const bad = rows.filter(r => r.gap > 1000);
          openCard('Analisis celah layanan',
            `<div class="kpi"><div><b>${rows.length - bad.length}/${rows.length}</b>zona terjangkau posko</div><div><b style="color:${bad.length ? 'var(--high)' : 'var(--posko)'}">${bad.length}</b>zona belum terjangkau</div></div>` +
            (bad.length ? '<div class="warn">Zona di bawah ini berjarak lebih dari 1 km dari posko mana pun. Pertimbangkan menambah posko atau titik kumpul di dekatnya.</div>' : '<div class="ok">Semua zona rawan sudah terjangkau posko.</div>') +
            rows.sort((a, b) => b.gap - a.gap).map(r => {
              const c = r.gap > 1000 ? COL.high : COL.posko;
              return rowFly(r.z.lat, r.z.lng, 14, ico(c, r.gap > 1000 ? 'bi-x-circle-fill' : 'bi-check-circle-fill') + `<div><b>${esc(r.z.name)}</b><br><span style="color:var(--muted)">${esc(r.z.kind)} · posko terdekat ${esc(r.best ? r.best.name.replace('Posko ', '') : '-')}, ${fmt(r.gap)} dari tepi zona</span></div>`);
            }).join('') +
            '<button class="btn btn-sm btn-outline-light w-100 mt-2" id="showRange"><i class="bi bi-bullseye me-1"></i>Tampilkan jangkauan 1 km</button>');
        }

        /* 3. Logistik */
        let LD = 3, LB = 'used';
        function cardLogi() {
          openCard('Kalkulator logistik',
            `<label class="form-label mb-1" for="ld">Durasi: <b id="ldv">${LD}</b> hari</label><input type="range" class="form-range" id="ld" min="1" max="14" value="${LD}">
            <div class="btn-group w-100 mb-3"><input type="radio" class="btn-check" name="lb" id="lb1" ${LB === 'used' ? 'checked' : ''}><label class="btn btn-outline-light btn-sm" for="lb1">Terisi saat ini</label><input type="radio" class="btn-check" name="lb" id="lb2" ${LB === 'cap' ? 'checked' : ''}><label class="btn btn-outline-light btn-sm" for="lb2">Kapasitas penuh</label></div><div id="lres"></div>`);
          $('ld').oninput = e => { LD = +e.target.value; $('ldv').textContent = LD; logiRes(); };
          $('lb1').onchange = () => { LB = 'used'; logiRes(); };
          $('lb2').onchange = () => { LB = 'cap'; logiRes(); };
          logiRes();
        }
        function logiRes() {
          const P = items.filter(i => i.type === 'posko').map(p => ({ p, n: LB === 'cap' ? p.cap : p.used }));
          const N = P.reduce((a, x) => a + x.n, 0);
          $('lres').innerHTML =
            `<div class="kpi"><div><b>${num(N)}</b>pengungsi</div><div><b>${num(N * 15 * LD)} L</b>air bersih</div><div><b>${num(N * 3 * LD)}</b>porsi makanan</div><div><b>${num(N)}</b>selimut</div><div><b>${Math.ceil(N / 50)}</b>kit P3K</div><div><b>${Math.ceil(N / 20)}</b>toilet darurat</div></div>
            <table class="table table-sm mb-1"><thead><tr><th>Posko</th><th class="text-end">Orang</th><th class="text-end">Air (L)</th><th class="text-end">Porsi</th></tr></thead><tbody>${P.map(x => `<tr><td>${esc(x.p.name.replace('Posko ', ''))}</td><td class="text-end">${x.n}</td><td class="text-end">${num(x.n * 15 * LD)}</td><td class="text-end">${num(x.n * 3 * LD)}</td></tr>`).join('')}</tbody></table>
            <div style="color:var(--muted);font-size:.68rem">Standar minimal: air 15 L/orang/hari, 3 porsi/hari, 1 selimut/orang, 1 kit P3K per 50 orang, 1 toilet per 20 orang.</div>`;
        }

        /* 4-6. Gempa, laporan, rentan */
        function cardGempa() {
          openCard('Gempa terkini (BMKG)', DB.gempa.map(g => rowFly(g.lat, g.lng, 8, ico(g.tsunami ? COL.high : '#a78bfa', 'bi-activity') +
            `<div><b>M ${g.mag}</b> · ${g.depth} km${g.live ? ' <span class="badge text-bg-success">Langsung</span>' : ''}<br>${esc(g.place)}<br><span style="color:var(--muted)">${esc(g.time)}</span>${g.tsunami ? '<br><b style="color:#ff8a94">Berpotensi tsunami, cek zona pesisir</b>' : ''}</div>`)).join('') +
            '<div style="color:var(--muted);font-size:.68rem;margin-top:.5rem">Data contoh. Gempa terbaru BMKG ditambahkan otomatis jika koneksi tersedia.</div>');
        }
        function cardLap() {
          const w = DB.laporan.filter(l => l.status !== 'valid').length;
          openCard('Laporan warga',
            `<div class="kpi"><div><b>${DB.laporan.length}</b>laporan masuk</div><div><b style="color:var(--mid)">${w}</b>menunggu verifikasi</div></div>` +
            DB.laporan.map(l => rowFly(l.lat, l.lng, 16, ico(l.status === 'valid' ? COL.posko : COL.mid, 'bi-megaphone-fill') +
              `<div class="flex-grow-1"><b>${esc(l.jenis)}</b> · ${esc(l.waktu)}<br>${esc(l.desc)}</div><button class="btn btn-sm ${l.status === 'valid' ? 'btn-success' : 'btn-outline-warning'}" data-v="${l.id}">${l.status === 'valid' ? 'Valid' : 'Verifikasi'}</button>`)).join(''));
        }
        function cardRen() {
          const tot = DB.rentan.reduce((a, r) => a + r.jumlah, 0), zr = DB.rentan.filter(r => inZone([r.lat, r.lng]).length);
          openCard('Kelompok rentan',
            `<div class="kpi"><div><b>${num(tot)}</b>warga rentan tercatat</div><div><b style="color:var(--high)">${num(zr.reduce((a, r) => a + r.jumlah, 0))}</b>berada di zona rawan</div></div>` +
            DB.rentan.map(r => {
              const z = inZone([r.lat, r.lng]).length;
              return rowFly(r.lat, r.lng, 16, ico('#c084fc', 'bi-people-fill') + `<div><b>${esc(r.nama)}</b><br>${esc(r.kat)} · ${r.jumlah} orang${z ? ' <span style="color:#ff8a94;font-weight:700">· zona rawan</span>' : ''}</div>`);
            }).join(''));
        }

        /* 7. Simulasi */
        let SC = 'Banjir', SH = 2;
        const SREF = { Banjir: { ref: 2, max: 6, den: 3500 }, Tsunami: { ref: 6, max: 20, den: 5000 } };
        function cardSim() {
          const S = SREF[SC];
          openCard('Simulasi bencana',
            `<div class="btn-group w-100 mb-3">${['Banjir', 'Tsunami'].map(k => `<input type="radio" class="btn-check" name="sc" id="sc${k}" ${SC === k ? 'checked' : ''}><label class="btn btn-outline-light btn-sm" for="sc${k}">${k}</label>`).join('')}</div>
            <label class="form-label mb-1" for="sh">${SC === 'Banjir' ? 'Ketinggian air' : 'Tinggi gelombang'}: <b id="shv"></b> m</label>
            <input type="range" class="form-range" id="sh" min="0.5" max="${S.max}" step="0.5" value="${SH}"><div id="sres"></div>`, true);
          $('scBanjir').onchange = () => { SC = 'Banjir'; SH = SREF.Banjir.ref; cardSim(); };
          $('scTsunami').onchange = () => { SC = 'Tsunami'; SH = SREF.Tsunami.ref; cardSim(); };
          $('sh').oninput = e => { SH = +e.target.value; simRes(); };
          simRes(true);
        }
        function simRes(fit) {
          const S = SREF[SC], f = .3 + .7 * SH / S.ref, Z = items.filter(i => i.type === 'rawan' && i.kind === SC);
          simL.clearLayers();
          let area = 0;
          Z.forEach(z => {
            const r = z.radius * f; area += Math.PI * r * r / 1e6;
            L.circle([z.lat, z.lng], { radius: r, color: '#fff', weight: 2, fillColor: '#22d3ee', fillOpacity: .4, interactive: false }).addTo(simL);
          });
          const inside = ll => Z.some(z => map.distance(ll, [z.lat, z.lng]) <= z.radius * f);
          const P = items.filter(i => i.type === 'posko'), pk = P.filter(i => inside([i.lat, i.lng])), rn = DB.rentan.filter(r => inside([r.lat, r.lng]));
          const lvl = SC === 'Tsunami' ? (SH < .5 ? 'Siaga' : SH <= 3 ? 'Waspada' : 'Awas') : null;
          $('shv').textContent = SH.toFixed(1);
          $('sres').innerHTML = (Z.length ? '' : `<div class="warn">Belum ada zona ${SC.toLowerCase()} di data.</div>`) +
            (lvl ? `<div class="${lvl === 'Awas' ? 'warn' : 'ok'}"><b>Status: ${lvl}</b></div>` : '') +
            `<div class="kpi"><div><b>${area.toFixed(1)} km²</b>luas terdampak</div><div><b style="color:var(--high)">${num(Math.round(area * S.den / 10) * 10)}</b>perkiraan warga terdampak</div><div><b>${pk.length}/${P.length}</b>posko terancam</div><div><b>${num(rn.reduce((a, r) => a + r.jumlah, 0))}</b>warga rentan terdampak</div></div>` +
            (pk.length ? '<b>Posko terancam, perlu relokasi</b>' + pk.map(x => rowFly(x.lat, x.lng, 16, ico(COL.high, 'bi-exclamation-triangle-fill') + `<div>${esc(x.name)}<br><span style="color:var(--muted)">${x.used}/${x.cap} orang</span></div>`)).join('') : '') +
            `<div style="color:var(--muted);font-size:.68rem;margin-top:.6rem">Model sederhana (ilustrasi): luas zona dikalikan faktor ketinggian, dengan asumsi kepadatan ${num(S.den)} jiwa/km². Bukan prediksi resmi.</div>`;
          if (fit && Z.length) map.flyToBounds(L.featureGroup(simL.getLayers()).getBounds(), { ...pads(380, 80), maxZoom: 14 });
        }

        /* Status koneksi */
        const net = () => { $('net').hidden = navigator.onLine; };
        listen(window, 'online', () => { net(); toast('Kembali online'); });
        listen(window, 'offline', () => { net(); toast('Anda offline. Data tersimpan tetap bisa dipakai'); });
        net();

        $('ib').onclick = e => {
          const ck = e.target.closest('[data-chk]');
          if (ck) { chk[+ck.dataset.chk] = !chk[+ck.dataset.chk]; buzz(8); siagaCard(); return; }
          const v = e.target.closest('[data-v]');
          if (v) {
            const l = DB.laporan.find(x => x.id === v.dataset.v);
            l.status = l.status === 'valid' ? 'menunggu' : 'valid';
            drawAll(); cardLap();
            toast(l.status === 'valid' ? 'Laporan diverifikasi' : 'Verifikasi dibatalkan');
            return;
          }
          const f = e.target.closest('[data-fly]');
          if (f) { const [a, b, z] = f.dataset.fly.split(',').map(Number); map.flyTo([a, b], z); return; }
          if (e.target.closest('#useLoc')) { wantNear = true; map.locate({ maxZoom: 16 }); }
          if (e.target.closest('#showRange')) { $('oRange').checked = true; render(); toast('Jangkauan 1 km ditampilkan'); }
        };
        map.on('locationfound', e => { if (wantNear) { wantNear = false; nearest(e.latlng); } });

        document.querySelectorAll('#bar button').forEach(b => b.onclick = () => {
          const a = b.dataset.a, l = b.dataset.l;
          if (a === 'near') {
            const was = mode === 'near';
            setMode(was ? null : 'near');
            was ? closeCard() : openCard('Posko terdekat', '<div style="color:var(--muted)">Klik peta untuk menandai lokasi warga, atau pakai lokasi Anda. Dashboard menghitung posko terdekat yang masih tersedia, jarak, dan waktu tempuhnya.</div>' + locBtn);
          } else if (a === 'gap') cardGap();
          else if (a === 'logi') cardLogi();
          else if (a === 'sim') cardSim();
          else if (a === 'tour') startTour();
          else if (a === 'alert') siagaOn ? stopSiaga() : startSiaga();
          else if (l) {
            const on = !map.hasLayer(G[l]);
            setLayer(l, on);
            if (on && l !== 'fas') ({ gempa: cardGempa, lap: cardLap, ren: cardRen })[l]();
            else if (!on) closeCard();
          }
          // pastikan tombol yang baru diketuk terlihat penuh di toolbar
          b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
        });

        /* 9. Update cepat posko */
        const stepper = it => `<div class="stp">${[-10, -1, 1, 10].map(d => `<button data-adj="${it.id}:${d}" aria-label="${d > 0 ? 'Tambah' : 'Kurangi'} ${Math.abs(d)} pengungsi">${d > 0 ? '+' : '−'}${Math.abs(d)}</button>`).join('')}</div>`;
        function adjust(id, d) {
          const it = items.find(x => x.id === id); if (!it) return;
          it.used = Math.max(0, Math.min(it.cap, it.used + d));
          save(); buzz(8);
          const open = layers[id] && layers[id].isPopupOpen && layers[id].isPopupOpen();
          render();
          if (open && layers[id]) layers[id].openPopup();
          if (stat(it)[0] === 'Penuh') toast(it.name + ' sudah penuh');
        }
        listen(document, 'click', e => {
          const b = e.target.closest('[data-adj]'); if (!b) return;
          e.stopPropagation(); e.preventDefault();
          const [id, d] = b.dataset.adj.split(':').map(Number);
          adjust(id, d);
        }, true);

        function setLayer(l, on) {
          const b = document.querySelector('#bar [data-l=' + l + ']');
          on ? G[l].addTo(map) : map.removeLayer(G[l]);
          b && b.classList.toggle('on', on);
        }
        function closeAll() {
          closeCard(); routeL.clearLayers(); map.closePopup();
          ['gempa', 'lap', 'ren', 'fas'].forEach(l => setLayer(l, false));
        }

        /* 10. Mode siaga */
        let siagaOn = false, siagaT = null, siagaZ = null, siagaEnd = 0, chk = [];
        const epiL = L.layerGroup().addTo(map), sirL = L.layerGroup().addTo(map);
        const EPI = [-2.05, 99.30], ETA_MIN = 25;
        const LANGKAH = ['Aktifkan sirene dan peringatan dini ke warga pesisir', 'Arahkan warga zona merah ke titik kumpul dan posko', 'Buka posko terdekat di zona aman', 'Verifikasi laporan warga yang masuk', 'Kirim logistik awal (air, makanan, selimut)', 'Koordinasi dengan BPBD provinsi, TNI dan Polri'];
        const pad = n => String(n).padStart(2, '0');
        function siagaTick() {
          const s = Math.max(0, Math.round((siagaEnd - Date.now()) / 1000));
          $('sTimer').textContent = s ? pad(Math.floor(s / 60)) + ':' + pad(s % 60) : 'TIBA';
        }
        function startSiaga() {
          stopSiaga(true);
          siagaOn = true; chk = LANGKAH.map(() => false);
          document.body.classList.add('siaga');
          $('siaga').hidden = false;
          buzz([200, 100, 200]);
          document.querySelector('#bar [data-a=alert]').classList.add('on');
          siagaEnd = Date.now() + ETA_MIN * 60000;
          siagaTick(); siagaT = setInterval(siagaTick, 1000);
          L.marker(EPI, { icon: L.divIcon({ className: '', html: '<div class="quake"><i class="bi bi-activity"></i></div>', iconSize: [40, 40], iconAnchor: [20, 20] }) })
            .bindTooltip('Pusat gempa M 7,4 (simulasi)', { className: 'lbl', permanent: true, direction: 'top', offset: [0, -22] }).addTo(epiL);
          const Z = items.filter(i => i.type === 'rawan' && i.kind === 'Tsunami');
          Z.forEach(z => L.circle([z.lat, z.lng], { radius: z.radius, color: '#fff', weight: 2, fillColor: '#ff4d5e', fillOpacity: .45, className: 'blink', interactive: false }).addTo(sirL));
          if (Z[0]) L.polyline([EPI, [Z[0].lat, Z[0].lng]], { color: '#ff4d5e', weight: 2, dashArray: '6 8', interactive: false }).addTo(sirL);
          siagaCard();
          map.flyToBounds([EPI, ...Z.map(z => [z.lat, z.lng])], { ...pads(380, 130), duration: 1.6 });
          siagaZ = setTimeout(() => {
            if (!siagaOn || !Z.length) return;
            let bb = null;
            Z.forEach(z => { const b = L.circle([z.lat, z.lng], { radius: z.radius }).getBounds(); bb = bb ? bb.extend(b) : b; });
            map.flyToBounds(bb, { ...pads(380, 130), maxZoom: 13, duration: 2 });
          }, 5000);
        }
        function stopSiaga(silent) {
          clearInterval(siagaT); clearTimeout(siagaZ);
          const was = siagaOn; siagaOn = false;
          document.body.classList.remove('siaga');
          $('siaga').hidden = true;
          document.querySelector('#bar [data-a=alert]').classList.remove('on');
          epiL.clearLayers(); sirL.clearLayers();
          if (was && !silent) {
            if ($('it').textContent.startsWith('Siaga')) closeCard();
            toast('Mode siaga dihentikan');
          }
        }
        function siagaCard() {
          if (!siagaOn) return;
          const Z = items.filter(i => i.type === 'rawan' && i.kind === 'Tsunami');
          const inside = ll => Z.some(z => map.distance(ll, [z.lat, z.lng]) <= z.radius);
          const area = Z.reduce((a, z) => a + Math.PI * z.radius * z.radius / 1e6, 0), warga = Math.round(area * 5000 / 10) * 10;
          const P = items.filter(i => i.type === 'posko'), safe = P.filter(p => !inside([p.lat, p.lng]));
          const sisa = safe.reduce((a, p) => a + Math.max(0, p.cap - p.used), 0), def = Math.max(0, warga - sisa);
          const rn = DB.rentan.filter(r => inside([r.lat, r.lng])).reduce((a, r) => a + r.jumlah, 0), c = Z[0];
          const near = safe.map(p => ({ p, d: c ? map.distance([c.lat, c.lng], [p.lat, p.lng]) : 0, s: Math.max(0, p.cap - p.used) })).filter(x => x.s > 0).sort((a, b) => a.d - b.d).slice(0, 4);
          const done = chk.filter(Boolean).length;
          openCard('Siaga tsunami (simulasi)',
            `<div class="kpi"><div><b style="color:var(--high)">${num(warga)}</b>perkiraan warga di zona</div><div><b>${num(sisa)}</b>sisa daya tampung posko</div><div><b style="color:${def ? 'var(--high)' : 'var(--posko)'}">${num(def)}</b>kekurangan daya tampung</div><div><b>${num(rn)}</b>warga rentan di zona</div></div>` +
            (def ? '<div class="warn">Daya tampung posko aman jauh dari cukup. Warga perlu diarahkan ke dataran tinggi dan titik kumpul, dan posko tambahan perlu dibuka.</div>' : '<div class="ok">Daya tampung posko aman mencukupi.</div>') +
            '<b>Posko aman terdekat dari zona</b>' + near.map(x => rowFly(x.p.lat, x.p.lng, 15, ico(COL.posko, 'bi-house-heart-fill') + `<div>${esc(x.p.name)}<br><span style="color:var(--muted)">${fmt(x.d)} dari zona · sisa ${x.s} tempat</span></div>`)).join('') +
            `<div class="mt-3"><b>Langkah 10 menit pertama</b> <span style="color:var(--muted)">(${done}/${LANGKAH.length})</span></div>` +
            LANGKAH.map((t, i) => `<div class="rw" data-chk="${i}"><i class="bi ${chk[i] ? 'bi-check-circle-fill' : 'bi-circle'}" style="color:${chk[i] ? COL.posko : 'var(--muted)'};font-size:1.1rem"></i><div style="${chk[i] ? 'text-decoration:line-through;opacity:.6' : ''}">${t}</div></div>`).join('') +
            '<div style="color:var(--muted);font-size:.68rem;margin-top:.6rem">Simulasi: skenario gempa M 7,4 dengan asumsi kepadatan 5.000 jiwa/km². Bukan prediksi resmi.</div>', true);
        }
        $('sStop').onclick = () => stopSiaga();

        /* 11. Mode presentasi */
        let tourOn = false, tourPaused = false, tourI = 0, tourT = null, tourBackup = null;
        const flyOnce = (ll, z, fn) => { map.flyTo(ll, z, { duration: 1.4 }); map.once('moveend', fn); };
        const TOUR = [
          { t: 'SiagaMap Padang', d: 'Satu peta untuk semua posko dan wilayah rawan bencana di Kota Padang, bisa dipakai petugas langsung dari HP.', ms: 6000, f: () => { closeAll(); $('fit').click(); } },
          { t: 'Wilayah rawan bencana', d: 'Setiap zona punya jenis bencana, tingkat risiko, dan radius. Zona tsunami di pesisir Pantai Padang ditandai risiko tinggi.', f: () => { closeAll(); const z = items.find(i => i.kind === 'Tsunami'); if (z) flyOnce([z.lat, z.lng], 13, () => { if (tourOn && tourI === 1 && layers[z.id]) layers[z.id].openPopup(); }); } },
          { t: 'Posko dan kapasitasnya', d: 'Posko menampilkan kapasitas, jumlah pengungsi, dan status. Hijau tersedia, kuning hampir penuh, merah penuh.', f: () => { closeAll(); const p = items.find(i => i.type === 'posko' && i.name.includes('GOR')); if (p) flyOnce([p.lat, p.lng], 15, () => { if (tourOn && tourI === 2 && layers[p.id]) layers[p.id].openPopup(); }); } },
          { t: 'Update cepat dari lapangan', d: 'Petugas mengetuk tombol plus dan minus untuk memperbarui jumlah pengungsi. Bar keterisian dan statistik ikut berubah langsung.', ms: 9000, f: () => { closeAll(); const p = items.find(i => i.type === 'posko' && i.name.includes('Kuranji')); if (p) flyOnce([p.lat, p.lng], 15, () => { if (!tourOn || tourI !== 3) return; layers[p.id] && layers[p.id].openPopup(); setTimeout(() => tourOn && tourI === 3 && adjust(p.id, 60), 2200); setTimeout(() => tourOn && tourI === 3 && adjust(p.id, 60), 4200); }); } },
          { t: 'Posko terdekat dan rute', d: 'Dari lokasi warga, dashboard mencari posko terdekat yang masih tersedia, menghitung jarak, dan menggambar rutenya.', ms: 9000, f: () => { closeAll(); nearest(L.latLng(-0.9470, 100.3520)); } },
          { t: 'Analisis celah layanan', d: 'Zona rawan yang berjarak lebih dari 1 km dari posko mana pun ditandai. Ini dasar untuk memutuskan lokasi posko baru.', f: () => { closeAll(); $('fit').click(); cardGap(); } },
          { t: 'Kebutuhan logistik', d: 'Dari jumlah pengungsi, dihitung kebutuhan air, makanan, selimut, P3K, dan toilet untuk beberapa hari ke depan.', f: () => { closeAll(); cardLogi(); } },
          { t: 'Simulasi tsunami', d: 'Geser tinggi gelombang untuk melihat luas area, perkiraan warga, dan posko yang terdampak.', f: () => { closeAll(); SC = 'Tsunami'; SH = 6; cardSim(); } },
          { t: 'Pemantauan gempa BMKG', d: 'Gempa terbaru muncul di peta, dan yang berpotensi tsunami diberi penanda merah.', f: () => { closeAll(); setLayer('gempa', true); cardGempa(); const g = DB.gempa[0]; if (g) map.flyTo([g.lat, g.lng], 8, { duration: 1.6 }); } },
          { t: 'Mode siaga darurat', d: 'Saat gempa berpotensi tsunami, dashboard beralih ke mode darurat: hitung mundur, zona berkedip, kekurangan daya tampung, dan langkah 10 menit pertama.', ms: 14000, f: () => { closeAll(); startSiaga(); } },
          { t: 'Siap dikembangkan', d: 'Data saat ini masih contoh. Langkah berikutnya: terhubung dengan data resmi BPBD, database, dan login petugas.', ms: 7000, f: () => { stopSiaga(true); closeAll(); $('fit').click(); } },
        ];
        function tourStep(i) {
          clearTimeout(tourT);
          if (i >= TOUR.length) { stopTour(); return; }
          tourI = i;
          const s = TOUR[i], ms = s.ms || 8000, pg = $('tP');
          $('tT').textContent = s.t; $('tD').textContent = s.d;
          $('tN').textContent = 'LANGKAH ' + (i + 1) + ' DARI ' + TOUR.length;
          pg.style.transition = 'none'; pg.style.width = '0';
          s.f();
          requestAnimationFrame(() => requestAnimationFrame(() => { pg.style.transition = `width ${ms}ms linear`; pg.style.width = '100%'; }));
          if (!tourPaused) tourT = setTimeout(() => tourStep(i + 1), ms);
        }
        function startTour() {
          if (tourOn) { stopTour(); return; }
          stopSiaga(true);
          tourOn = true; tourPaused = false;
          tourBackup = JSON.parse(JSON.stringify(items));
          $('tour').hidden = false;
          $('tPause').innerHTML = '<i class="bi bi-pause-fill"></i>';
          if (isMobile()) setSnap('peek');
          document.querySelector('#bar [data-a=tour]').classList.add('on');
          tourStep(0);
        }
        function stopTour() {
          clearTimeout(tourT); tourOn = false;
          $('tour').hidden = true;
          stopSiaga(true);
          if (tourBackup) { items = tourBackup; tourBackup = null; save(); render(); }
          closeAll();
          document.querySelector('#bar [data-a=tour]').classList.remove('on');
          $('fit').click();
          toast('Mode presentasi selesai');
        }
        $('tStop').onclick = stopTour;
        $('tNext').onclick = () => { tourPaused = false; $('tPause').innerHTML = '<i class="bi bi-pause-fill"></i>'; tourStep(tourI + 1); };
        $('tPause').onclick = () => {
          tourPaused = !tourPaused;
          $('tPause').innerHTML = tourPaused ? '<i class="bi bi-play-fill"></i>' : '<i class="bi bi-pause-fill"></i>';
          if (tourPaused) { clearTimeout(tourT); const pg = $('tP'); pg.style.width = getComputedStyle(pg).width; pg.style.transition = 'none'; }
          else tourStep(tourI);
        };

        /* Pintasan keyboard: Esc keluar mode, / cari, panah kanan lanjut presentasi */
        listen(window, 'keydown', e => {
          const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
          if (e.key === 'Escape') {
            if (tourOn) stopTour();
            else if (siagaOn) stopSiaga();
            else if (mode) setMode(null);
            else if (card.classList.contains('show')) closeCard();
          } else if (!typing && e.key === '/') {
            e.preventDefault();
            if (isMobile()) setSnap('half'); else panel.classList.remove('min');
            $('q').focus();
          } else if (!typing && tourOn && e.key === 'ArrowRight') $('tNext').click();
        });

        /* Toolbar: geser dengan drag mouse dan scroll wheel */
        const bar = $('bar');
        let dragging = false, moved = false, sx = 0, sl = 0;
        listen(bar, 'pointerdown', e => {
          if (e.pointerType !== 'mouse') return;   // layar sentuh sudah bisa digeser sendiri
          dragging = true; moved = false; sx = e.clientX; sl = bar.scrollLeft;
        });
        listen(window, 'pointermove', e => {
          if (!dragging) return;
          const dx = e.clientX - sx;
          if (Math.abs(dx) > 4) { moved = true; bar.classList.add('drag'); }
          if (moved) bar.scrollLeft = sl - dx;
        });
        listen(window, 'pointerup', () => { dragging = false; bar.classList.remove('drag'); });
        // setelah drag, jangan anggap sebagai klik tombol
        listen(bar, 'click', e => {
          if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; }
        }, true);
        listen(bar, 'wheel', e => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { bar.scrollLeft += e.deltaY; e.preventDefault(); }
        }, { passive: false });

        /* Gempa terbaru BMKG */
        fetch('https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json').then(r => r.json()).then(j => {
          const g = j.Infogempa.gempa, [lat, lng] = g.Coordinates.split(',').map(Number);
          DB.gempa.unshift({ mag: +g.Magnitude, depth: parseInt(g.Kedalaman), place: g.Wilayah, lat, lng, time: g.Tanggal + ' ' + g.Jam, tsunami: /tsunami/i.test(g.Potensi) && !/tidak/i.test(g.Potensi), live: true });
          drawAll();
        }).catch(() => {});

        ['oLabel', 'oRange', 'oDrag'].forEach(id => $(id).onchange = () => {
          render();
          if (id === 'oDrag') toast($(id).checked ? 'Seret pin posko untuk memindahkan' : 'Mode geser dimatikan');
        });
        let me;
        $('loc').onclick = () => map.locate({ setView: true, maxZoom: 16 });
        map.on('locationfound', e => {
          if (me) me.remove();
          me = L.circleMarker(e.latlng, { radius: 8, color: '#fff', weight: 3, fillColor: '#5b8cff', fillOpacity: 1 }).addTo(map).bindTooltip('Lokasi Anda', { className: 'lbl' });
        });
        map.on('locationerror', () => toast('Lokasi tidak bisa diakses. Izinkan akses lokasi di browser.'));

        drawAll();
        render();
        setTimeout(() => $('fit').click(), 200);

        cleanups.push(() => {
          clearInterval(siagaT); clearTimeout(siagaZ); clearTimeout(tourT); clearTimeout(tt);
          document.body.classList.remove('siaga', 'card-open');
          map.remove();
        });
      },

      destroy() { cleanups.forEach(f => f()); },
    };
  });
});