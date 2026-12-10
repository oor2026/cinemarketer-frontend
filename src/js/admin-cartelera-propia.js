// ==============================================
// admin-cartelera-propia.js — cines cargados a mano (sin agendadecine)
// ==============================================
const adminCarteleraPropia = (() => {
    const API = () => `${CONFIG.API_URL}/admin/cartelera-propia`;
    const H = () => ({ 'Authorization': `Bearer ${localStorage.getItem('token')}` });
    const HJ = () => ({ ...H(), 'Content-Type': 'application/json' });

    const st = { cines: [], peliculas: [], cine: null, desde: null, tab: 'cartelera', per: '30d', metricas: null };

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const iso = d => d.toISOString().slice(0, 10);
    const lunesDe = d => { const x = new Date(d); x.setHours(12, 0, 0, 0); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return x; };
    const sumar = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

    const css = 'padding:.55rem .7rem;border:1px solid #d0d7e2;border-radius:8px;font-size:.9rem;width:100%;box-sizing:border-box;';
    const btn = 'background:#1a3a6b;color:#fff;border:0;border-radius:8px;padding:.55rem 1rem;cursor:pointer;font-weight:600;';
    const btn2 = 'background:#eef2f9;color:#1a3a6b;border:0;border-radius:8px;padding:.45rem .8rem;cursor:pointer;';
    const card = 'background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:1.1rem;margin-bottom:1rem;';

    async function api(path, opts = {}) {
        const r = await fetch(API() + path, { ...opts });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'Error');
        return data;
    }

    async function init() {
        try {
            [st.cines, st.peliculas] = await Promise.all([
                api('/cines', { headers: H() }),
                api('/peliculas', { headers: H() })
            ]);
            if (!st.cine && st.cines.length) st.cine = st.cines[0].id;
            if (!st.desde) st.desde = lunesDe(new Date());
            await render();
        } catch (e) { document.getElementById('cpContenido').innerHTML = `<p>${esc(e.message)}</p>`; }
    }

    const cineActual = () => st.cines.find(c => c.id === st.cine);

    async function render() {
        const el = document.getElementById('cpContenido');
        const c = cineActual();
        let html = `<div style="${card}"><div style="display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;">
            <select id="cpCineSel" style="${css}max-width:320px;" onchange="adminCarteleraPropia.elegirCine(this.value)">
              ${st.cines.map(x => `<option value="${x.id}" ${x.id === st.cine ? 'selected' : ''}>${esc(x.name)} — ${esc(x.city)}</option>`).join('')}
              ${st.cines.length ? '' : '<option>(sin cines cargados)</option>'}
            </select>
            <button style="${btn}" onclick="adminCarteleraPropia.formCine(null)"><i class="fas fa-plus"></i> Nuevo cine</button>
            ${c ? `<button style="${btn2}" onclick="adminCarteleraPropia.formCine(${c.id})"><i class="fas fa-pen"></i> Editar cine y precios</button>` : ''}
            ${c ? `<button style="${btn2}" onclick="adminCarteleraPropia.personal()"><i class="fas fa-users"></i> Personal</button>` : ''}
          </div>
          ${c ? `<p style="margin:.7rem 0 0;color:#566;">${esc(c.address)} · Precios: 2D ${c.precios['2D'] ?? '—'} · 3D ${c.precios['3D'] ?? '—'}</p>` : ''}
        </div>`;
        html += `<div style="display:flex;gap:.3rem;border-bottom:1px solid #e3e8f0;margin-bottom:1rem;">
            ${tabBtn('cartelera', 'fa-film', 'Cartelera')}${tabBtn('metricas', 'fa-chart-column', 'Métricas')}${tabBtn('premios', 'fa-gift', 'Premios y canjes')}</div>`;
        if (st.tab === 'metricas') {
            html += await seccionMetricas(c);
        } else if (st.tab === 'premios') {
            html += await seccionPremios(c);
        } else {
            html += seccionPeliculas();
            if (c) html += await seccionFunciones(c);
        }
        el.innerHTML = html;
    }

    // ---------- Cine + precios ----------
    function formCine(id) {
        const c = id ? st.cines.find(x => x.id === id) : { province: 'Buenos Aires', precios: {} };
        const f = (k, label, v, extra = '') => `<label style="display:block;margin-bottom:.6rem;font-size:.85rem;color:#445;">${label}
            <input id="cc_${k}" value="${esc(v ?? '')}" style="${css}" ${extra}></label>`;
        modal(`<h3 style="margin-top:0;">${id ? 'Editar' : 'Nuevo'} cine</h3>
            ${f('name', 'Nombre', c.name)}${f('province', 'Provincia', c.province)}${f('city', 'Localidad', c.city)}
            ${f('address', 'Dirección', c.address)}
            <div style="display:flex;gap:.6rem;">${f('lat', 'Latitud (ej. -34.1977)', c.lat)}${f('lng', 'Longitud (ej. -60.7337)', c.lng)}</div>
            ${f('phone', 'Teléfono', c.phone)}${f('website', 'Web / Instagram', c.website)}
            <label style="display:block;margin-bottom:.6rem;font-size:.85rem;color:#445;">Descripción
              <textarea id="cc_description" style="${css}" rows="2">${esc(c.description ?? '')}</textarea></label>
            <div style="display:flex;gap:.6rem;">${f('p2D', 'Precio 2D', c.precios['2D'])}${f('p3D', 'Precio 3D', c.precios['3D'])}</div>
            <label style="display:block;margin-bottom:.6rem;font-size:.85rem;color:#445;">Logotipo ${c.logoUrl ? '(dejá vacío para conservar el actual)' : '(opcional, se puede sumar después)'}
              ${c.logoUrl ? `<img src="${esc(c.logoUrl)}" style="display:block;height:48px;margin:.3rem 0;">` : ''}
              <input type="file" id="cc_logo" accept="image/*" style="${css}"></label>
            <div style="text-align:right;margin-top:.8rem;">
              <button style="${btn2}" onclick="adminCarteleraPropia.cerrar()">Cancelar</button>
              <button style="${btn}" onclick="adminCarteleraPropia.guardarCine(${id || 'null'})">Guardar</button></div>`);
    }

    async function guardarCine(id) {
        const v = k => document.getElementById('cc_' + k).value.trim();
        const body = { name: v('name'), province: v('province'), city: v('city'), address: v('address'),
            lat: v('lat'), lng: v('lng'), phone: v('phone'), website: v('website'), description: v('description') };
        try {
            const saved = await api(id ? `/cines/${id}` : '/cines', { method: id ? 'PUT' : 'POST', headers: HJ(), body: JSON.stringify(body) });
            const precios = {};
            if (v('p2D')) precios['2D'] = v('p2D');
            if (v('p3D')) precios['3D'] = v('p3D');
            if (Object.keys(precios).length) await api(`/cines/${saved.id}/precios`, { method: 'PUT', headers: HJ(), body: JSON.stringify(precios) });
            const logo = document.getElementById('cc_logo')?.files[0];
            if (logo) {
                const fd = new FormData();
                fd.append('image', logo);
                await api(`/cines/${saved.id}/logo`, { method: 'POST', headers: H(), body: fd });
            }
            st.cine = saved.id;
            cerrar(); toast('Cine guardado', 'success'); init();
        } catch (e) { toast(e.message, 'error'); }
    }

    // ---------- Películas ----------
    function seccionPeliculas() {
        const activas = st.peliculas.filter(p => p.active);
        return `<div style="${card}"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.7rem;">
            <strong>Películas (${activas.length})</strong>
            <button style="${btn}" onclick="adminCarteleraPropia.formPelicula(null)"><i class="fas fa-plus"></i> Nueva película</button></div>
            <div style="display:flex;gap:.8rem;flex-wrap:wrap;">
            ${activas.map(p => `<div style="width:120px;text-align:center;font-size:.8rem;">
                <img src="${esc(p.posterUrl)}" style="width:120px;height:170px;object-fit:cover;border-radius:8px;">
                <div style="margin:.3rem 0;">${esc(p.title)}</div>
                <button style="${btn2}" onclick="adminCarteleraPropia.formPelicula(${p.id})">Editar</button>
                <button style="${btn2}" onclick="adminCarteleraPropia.quitarPelicula(${p.id})">Quitar</button></div>`).join('')
            || '<span style="color:#778;">Todavía no hay películas cargadas.</span>'}
            </div></div>`;
    }

    function formPelicula(id) {
        st.posterImportado = null;
        const p = id ? st.peliculas.find(x => x.id === id) : { genres: '', durationMinutes: '' };
        const f = (k, label, v) => `<label style="display:block;margin-bottom:.6rem;font-size:.85rem;color:#445;">${label}
            <input id="cm_${k}" value="${esc(v ?? '')}" style="${css}"></label>`;
        modal(`<h3 style="margin-top:0;">${id ? 'Editar' : 'Nueva'} película</h3>
            ${id ? '' : `<div style="background:#f5f7fb;border-radius:10px;padding:.7rem;margin-bottom:.8rem;">
              <label style="font-size:.85rem;color:#445;">Buscar en agendadecine (trae todos los datos y el póster)
                <input id="cm_buscar" placeholder="Escribí el título…" oninput="adminCarteleraPropia.buscarAgenda(this.value)" style="${css}"></label>
              <div id="cm_resultados" style="margin-top:.4rem;"></div>
              <label style="display:block;margin-top:.7rem;font-size:.85rem;color:#445;">Buscar en TMDB (películas fuera de cartelera: ciclos, cine club, eventos)
                <input id="cm_buscarTmdb" placeholder="Escribí el título…" oninput="adminCarteleraPropia.buscarTmdb(this.value)" style="${css}"></label>
              <div id="cm_resultadosTmdb" style="margin-top:.4rem;"></div>
              <div style="font-size:.78rem;color:#778;margin-top:.3rem;">Si no está en ninguno, completá los datos a mano.</div></div>`}
            <div id="cm_posterVista"></div>
            ${f('title', 'Título', p.title)}
            <label style="display:block;margin-bottom:.6rem;font-size:.85rem;color:#445;">Sinopsis
              <textarea id="cm_synopsis" style="${css}" rows="4">${esc(p.synopsis ?? '')}</textarea></label>
            ${f('genres', 'Géneros (separados por coma: Drama, Comedia)', p.genres)}
            ${f('durationMinutes', 'Duración (minutos)', p.durationMinutes)}
            <label style="display:block;margin-bottom:.6rem;"><input type="checkbox" id="cm_argentine" ${p.argentine ? 'checked' : ''}> Es una película argentina</label>
            <label style="display:block;margin-bottom:.6rem;font-size:.85rem;color:#445;">Póster ${id ? '(dejá vacío para conservar el actual)' : '(obligatorio)'}
              <input type="file" id="cm_image" accept="image/*" style="${css}"></label>
            <div style="text-align:right;margin-top:.8rem;">
              <button style="${btn2}" onclick="adminCarteleraPropia.cerrar()">Cancelar</button>
              <button style="${btn}" onclick="adminCarteleraPropia.guardarPelicula(${id || 'null'})">Guardar</button></div>`);
    }

        let _tBusca = null;
        function buscarAgenda(q) {
            clearTimeout(_tBusca);
            const out = document.getElementById('cm_resultados');
            if (!q || q.trim().length < 2) { out.innerHTML = ''; return; }
            _tBusca = setTimeout(async () => {
                try {
                    st.resultadosAgenda = await api(`/peliculas/buscar-agendadecine?q=${encodeURIComponent(q.trim())}`, { headers: H() });
                    out.innerHTML = st.resultadosAgenda.map((r, i) => `<div onclick="adminCarteleraPropia.usarDeAgenda(${i})"
                        style="display:flex;gap:.5rem;align-items:center;padding:.3rem;border-radius:8px;cursor:pointer;background:#fff;margin-bottom:.25rem;">
                        <img src="${esc(r.posterUrl)}" style="width:32px;height:46px;object-fit:cover;border-radius:4px;">
                        <span style="font-size:.85rem;">${esc(r.title)}</span></div>`).join('')
                        || '<span style="font-size:.8rem;color:#778;">Sin resultados en agendadecine.</span>';
                } catch (e) { out.innerHTML = `<span style="color:#b33;font-size:.8rem;">${esc(e.message)}</span>`; }
            }, 300);
        }

    // Rellena el formulario con los datos de una película traída de agendadecine o de TMDB.
    function aplicarDatos(r, origen) {
        const set = (k, v) => { document.getElementById('cm_' + k).value = v ?? ''; };
        set('title', r.title); set('synopsis', r.synopsis); set('genres', r.genres); set('durationMinutes', r.durationMinutes);
        document.getElementById('cm_argentine').checked = !!r.argentine;
        st.posterImportado = r.posterUrl || null;
        document.getElementById('cm_posterVista').innerHTML = r.posterUrl
            ? `<div style="display:flex;gap:.6rem;align-items:center;margin-bottom:.6rem;"><img src="${esc(r.posterUrl)}" style="height:90px;border-radius:6px;">
               <span style="font-size:.8rem;color:#445;">Se usa el póster de ${origen} (se copia a nuestro servidor). Si elegís otro archivo abajo, se usa ese.</span></div>`
            : `<div style="font-size:.8rem;color:#b33;margin-bottom:.6rem;">${origen} no tiene póster de esta película: subí uno abajo.</div>`;
        document.getElementById('cm_resultados').innerHTML = '';
        document.getElementById('cm_resultadosTmdb').innerHTML = '';
        const faltan = ['synopsis', 'genres', 'durationMinutes'].filter(k => !document.getElementById('cm_' + k).value.trim());
        if (faltan.length) toast(`${origen} no trae todos los datos: completá los que faltan`, 'info');
    }

    function usarDeAgenda(i) {
        aplicarDatos(st.resultadosAgenda[i], 'agendadecine');
    }

        let _tTmdb = null;
        function buscarTmdb(q) {
            clearTimeout(_tTmdb);
            const out = document.getElementById('cm_resultadosTmdb');
            if (!q || q.trim().length < 2) { out.innerHTML = ''; return; }
            _tTmdb = setTimeout(async () => {
                try {
                    st.resultadosTmdb = await api(`/peliculas/buscar-tmdb?q=${encodeURIComponent(q.trim())}`, { headers: H() });
                    out.innerHTML = st.resultadosTmdb.map((r, i) => `<div onclick="adminCarteleraPropia.usarDeTmdb(${i})"
                        style="display:flex;gap:.5rem;align-items:center;padding:.3rem;border-radius:8px;cursor:pointer;background:#fff;margin-bottom:.25rem;">
                        ${r.thumbUrl ? `<img src="${esc(r.thumbUrl)}" style="width:32px;height:46px;object-fit:cover;border-radius:4px;">`
                                     : '<div style="width:32px;height:46px;background:#e3e8f0;border-radius:4px;"></div>'}
                        <span style="font-size:.85rem;">${esc(r.title)} <span style="color:#778;">${esc(r.year)}</span></span></div>`).join('')
                        || '<span style="font-size:.8rem;color:#778;">Sin resultados en TMDB.</span>';
                } catch (e) { out.innerHTML = `<span style="color:#b33;font-size:.8rem;">${esc(e.message)}</span>`; }
            }, 300);
        }

        async function usarDeTmdb(i) {
            const r = st.resultadosTmdb[i];
            try {
                const d = await api(`/peliculas/tmdb/${r.tmdbId}`, { headers: H() });
                aplicarDatos(d, 'TMDB');
            } catch (e) { toast(e.message, 'error'); }
        }

    async function guardarPelicula(id) {
        const v = k => document.getElementById('cm_' + k).value.trim();
        const fd = new FormData();
        fd.append('title', v('title'));
        fd.append('synopsis', v('synopsis'));
        fd.append('genres', v('genres'));
        fd.append('durationMinutes', v('durationMinutes'));
        fd.append('argentine', document.getElementById('cm_argentine').checked);
        const file = document.getElementById('cm_image').files[0];
        if (file) fd.append('image', file);
        else if (!id && st.posterImportado) fd.append('posterUrl', st.posterImportado);
        try {
            await api(id ? `/peliculas/${id}` : '/peliculas', { method: id ? 'PUT' : 'POST', headers: H(), body: fd });
            cerrar(); toast('Película guardada', 'success'); init();
        } catch (e) { toast(e.message, 'error'); }
    }

    async function quitarPelicula(id) {
        if (!confirm('¿Quitar esta película? Sus funciones dejan de mostrarse.')) return;
        try { await api(`/peliculas/${id}`, { method: 'DELETE', headers: H() }); toast('Película quitada', 'success'); init(); }
        catch (e) { toast(e.message, 'error'); }
    }

    // ---------- Funciones ----------
    async function seccionFunciones(c) {
        const d0 = st.desde, d1 = sumar(d0, 6);
        let fs = [];
        try { fs = await api(`/funciones?cinemaId=${c.id}&desde=${iso(d0)}&hasta=${iso(d1)}`, { headers: H() }); } catch (e) { }
        const dias = Array.from({ length: 7 }, (_, i) => sumar(d0, i));
        const cols = dias.map((d, i) => {
            const delDia = fs.filter(f => f.date === iso(d));
            return `<div style="flex:1;min-width:120px;border:1px solid #e3e8f0;border-radius:8px;padding:.5rem;">
              <div style="font-weight:600;font-size:.85rem;margin-bottom:.4rem;">${DIAS[i]} ${d.getDate()}/${d.getMonth() + 1}</div>
              ${delDia.map(f => `<div style="font-size:.78rem;margin-bottom:.35rem;background:#f5f7fb;border-radius:6px;padding:.3rem .4rem;">
                  <b>${esc(f.time.slice(0, 5))}</b> ${esc(f.movieTitle)}<br>${esc(f.format)} · ${esc(f.language)}
                  <a href="#" style="float:right;color:#b33;" onclick="adminCarteleraPropia.borrarFuncion(${f.id});return false;">✕</a></div>`).join('')
                || '<span style="color:#aab;font-size:.78rem;">—</span>'}</div>`;
        }).join('');
        return `<div style="${card}"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:.5rem;margin-bottom:.7rem;">
            <strong>Funciones de ${esc(c.name)}</strong>
            <div>
              <button style="${btn2}" onclick="adminCarteleraPropia.semana(-7)">◀</button>
              <span style="margin:0 .5rem;">${iso(d0)} → ${iso(d1)}</span>
              <button style="${btn2}" onclick="adminCarteleraPropia.semana(7)">▶</button>
              <button style="${btn2}" onclick="adminCarteleraPropia.copiarSemana()">Copiar esta semana a la siguiente</button>
              <button style="${btn}" onclick="adminCarteleraPropia.formLote()"><i class="fas fa-plus"></i> Cargar funciones</button>
            </div></div>
            <div style="display:flex;gap:.5rem;flex-wrap:wrap;">${cols}</div></div>`;
    }

    function semana(n) { st.desde = sumar(st.desde, n); render(); }
    function elegirCine(id) { st.cine = Number(id); st.metricas = null; render(); }

    function formLote() {
        const peliculas = st.peliculas.filter(p => p.active);
        if (!peliculas.length) { toast('Primero cargá una película', 'error'); return; }
        const checks = Array.from({ length: 7 }, (_, i) => { const d = sumar(st.desde, i);
            return `<label style="margin-right:.7rem;font-size:.85rem;"><input type="checkbox" class="cl_dia" value="${iso(d)}"> ${DIAS[i]} ${d.getDate()}/${d.getMonth() + 1}</label>`; }).join('');
        const cineNombre = cineActual()?.name || '';
        modal(`<h3 style="margin-top:0;">Cargar funciones</h3>
            <div style="background:#eef2f9;border-radius:10px;padding:.6rem .8rem;margin-bottom:.8rem;font-size:.9rem;color:#1a3a6b;">
              <i class="fas fa-location-dot"></i> Cine: <b>${esc(cineNombre)}</b>
              <div style="font-size:.78rem;color:#556;margin-top:.15rem;">Para cargar en otro cine, cerrá esto y cambialo en el selector de arriba.</div></div>
            <label style="display:block;margin-bottom:.6rem;font-size:.85rem;">Película
              <select id="cl_movie" style="${css}">${peliculas.map(p => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}</select></label>
            <div style="margin-bottom:.6rem;"><div style="font-size:.85rem;margin-bottom:.3rem;">Días de la semana mostrada</div>${checks}</div>
            <label style="display:block;margin-bottom:.6rem;font-size:.85rem;">Horarios (separados por coma, formato 24 h)
              <input id="cl_times" placeholder="20:00, 22:15" style="${css}"></label>
            <div style="display:flex;gap:.6rem;">
              <label style="flex:1;font-size:.85rem;">Formato<select id="cl_format" style="${css}"><option>2D</option><option>3D</option></select></label>
              <label style="flex:1;font-size:.85rem;">Idioma<select id="cl_lang" style="${css}"><option>Castellano</option><option>Subtitulada</option></select></label></div>
            <div style="text-align:right;margin-top:.8rem;">
              <button style="${btn2}" onclick="adminCarteleraPropia.cerrar()">Cancelar</button>
              <button style="${btn}" onclick="adminCarteleraPropia.guardarLote()">Crear funciones</button></div>`);
    }

    async function guardarLote() {
        const days = [...document.querySelectorAll('.cl_dia:checked')].map(x => x.value);
        const times = document.getElementById('cl_times').value.split(',').map(s => s.trim()).filter(Boolean)
            .map(s => (s.length === 4 && s.includes(':') ? '0' + s : s));
        const body = { cinemaId: st.cine, movieId: Number(document.getElementById('cl_movie').value), days, times,
            format: document.getElementById('cl_format').value, language: document.getElementById('cl_lang').value };
        try {
            const r = await api('/funciones/lote', { method: 'POST', headers: HJ(), body: JSON.stringify(body) });
            cerrar(); toast(`${r.creadas} creadas, ${r.omitidas} ya existían`, 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
    }

    async function copiarSemana() {
        if (!confirm('¿Copiar las funciones de la semana mostrada a la semana siguiente?')) return;
        try {
            const r = await api('/funciones/copiar-semana', { method: 'POST', headers: HJ(),
                body: JSON.stringify({ cinemaId: st.cine, origenDesde: iso(st.desde) }) });
            toast(`${r.creadas} copiadas, ${r.omitidas} ya existían`, 'success'); semana(7);
        } catch (e) { toast(e.message, 'error'); }
    }

    async function borrarFuncion(id) {
        try { await api(`/funciones/${id}`, { method: 'DELETE', headers: H() }); render(); }
        catch (e) { toast(e.message, 'error'); }
    }

        // ---------- Personal del cine (cuentas que ingresan por cine-login) ----------
        const TIPOS = { SCANNER: 'Escaneador', ADMIN: 'Administrador' };

        async function personal() {
            const c = cineActual();
            if (!c) return;
            try {
                const lista = await api(`/cines/${c.id}/personal`, { headers: H() });
                modal(`<h3 style="margin-top:0;">Personal — ${esc(c.name)}</h3>
                    ${lista.map(p => `<div style="border:1px solid #e3e8f0;border-radius:10px;padding:.6rem .7rem;margin-bottom:.5rem;${p.active ? '' : 'opacity:.55;'}">
                        <b>${esc(p.name)}</b> <span style="color:#667;font-size:.85rem;">${esc(p.email)}</span><br>
                        <select onchange="adminCarteleraPropia.cambiarTipo(${p.id}, this.value)" style="${css}width:auto;margin:.35rem .3rem 0 0;">
                            ${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${p.type === k ? 'selected' : ''}>${v}</option>`).join('')}
                        </select>
                        <button style="${btn2}" onclick="adminCarteleraPropia.reiniciarClave(${p.id})">Reiniciar clave</button>
                        <button style="${btn2}" onclick="adminCarteleraPropia.alternarActivo(${p.id}, ${!p.active})">${p.active ? 'Desactivar' : 'Activar'}</button>
                        <div style="font-size:.78rem;color:#889;margin-top:.25rem;">${p.mustChangePassword ? 'Aún no cambió la clave temporal' : 'Clave propia'}${p.lastLoginAt ? ' · último ingreso ' + esc(p.lastLoginAt.replace('T', ' ').slice(0, 16)) : ' · nunca ingresó'}</div>
                    </div>`).join('') || '<p style="color:#778;">Todavía no hay cuentas para este cine.</p>'}
                    <hr style="border:0;border-top:1px solid #e3e8f0;margin:.9rem 0;">
                    <b style="font-size:.9rem;">Nueva cuenta</b>
                    <input id="ps_name" placeholder="Nombre" style="${css}margin:.4rem 0;">
                    <input id="ps_email" type="email" placeholder="Email" style="${css}margin-bottom:.4rem;">
                    <select id="ps_type" style="${css}margin-bottom:.6rem;">
                        <option value="SCANNER">Escaneador (solo escanea en la puerta)</option>
                        <option value="ADMIN">Administrador (panel del cine, también escanea)</option>
                    </select>
                    <div style="text-align:right;">
                        <button style="${btn2}" onclick="adminCarteleraPropia.cerrar()">Cerrar</button>
                        <button style="${btn}" onclick="adminCarteleraPropia.crearPersonal()">Crear cuenta</button>
                    </div>`);
            } catch (e) { toast(e.message, 'error'); }
        }

    function mostrarClave(nombre, email, clave, emailEnviado) {
        const login = new URL('../cine-login.html', window.location.href).href;
        const aviso = emailEnviado
            ? `<p style="font-size:.85rem;color:#1a7f4b;">✔ Le enviamos estos datos por mail a ${esc(email)}.</p>`
            : `<p style="font-size:.85rem;color:#b3261e;">⚠ No se pudo enviar el mail (o la cuenta está desactivada). Pasale los datos vos.</p>`;
        modal(`<h3 style="margin-top:0;">Clave temporal</h3>
            <p style="font-size:.9rem;color:#445;">Estos son los datos de <b>${esc(nombre)}</b>. <b>La clave no se vuelve a mostrar</b>: en su primer ingreso va a tener que elegir una propia.</p>
            ${aviso}
                <textarea id="ps_datos" readonly rows="4" style="${css}">Ingreso: ${login}\nEmail: ${email}\nClave temporal: ${clave}</textarea>
                <div style="text-align:right;margin-top:.8rem;">
                    <button style="${btn2}" onclick="adminCarteleraPropia.personal()">Volver</button>
                    <button style="${btn}" onclick="navigator.clipboard.writeText(document.getElementById('ps_datos').value);toast('Datos copiados','success')">Copiar</button>
                </div>`);
        }

        async function crearPersonal() {
            const c = cineActual();
            const body = { name: document.getElementById('ps_name').value.trim(), email: document.getElementById('ps_email').value.trim(),
                type: document.getElementById('ps_type').value };
            try {
                const r = await api(`/cines/${c.id}/personal`, { method: 'POST', headers: HJ(), body: JSON.stringify(body) });
            mostrarClave(r.personal.name, r.personal.email, r.claveTemporal, r.emailEnviado);
        } catch (e) { toast(e.message, 'error'); }
    }

    async function cambiarTipo(id, tipo) {
            try { await api(`/personal/${id}`, { method: 'PUT', headers: HJ(), body: JSON.stringify({ type: tipo }) }); toast('Permiso actualizado', 'success'); }
            catch (e) { toast(e.message, 'error'); }
        }

        async function alternarActivo(id, activo) {
            try { await api(`/personal/${id}`, { method: 'PUT', headers: HJ(), body: JSON.stringify({ active: activo }) }); personal(); }
            catch (e) { toast(e.message, 'error'); }
        }

        async function reiniciarClave(id) {
            if (!confirm('Se genera una clave temporal nueva y la actual deja de funcionar. ¿Continuar?')) return;
            try {
                const r = await api(`/personal/${id}/reiniciar-clave`, { method: 'POST', headers: H() });
            mostrarClave(r.personal.name, r.personal.email, r.claveTemporal, r.emailEnviado);
        } catch (e) { toast(e.message, 'error'); }
    }

    // ---------- Métricas del programa de visitas ----------
    function tabBtn(id, icono, texto) {
        const on = st.tab === id;
        return `<button onclick="adminCarteleraPropia.elegirTab('${id}')" style="background:none;border:0;border-bottom:2px solid ${on ? '#1a3a6b' : 'transparent'};color:${on ? '#1a3a6b' : '#667'};font-weight:${on ? 600 : 400};padding:.55rem .9rem;cursor:pointer;font-size:.95rem;"><i class="fas ${icono}"></i> ${texto}</button>`;
    }

    function cargarRenderer() {
        if (window.MetricasVisitas) return Promise.resolve();
        return new Promise((ok, fallo) => {
            const s = document.createElement('script');
            s.src = new URL('../js/metricas-visitas.js?v=2', window.location.href).href;
            s.onload = ok;
            s.onerror = () => fallo(new Error('No se pudo cargar el módulo de métricas'));
            document.head.appendChild(s);
        });
    }

    async function seccionMetricas(c) {
        if (!c) return `<div style="${card}">Elegí un cine para ver sus métricas.</div>`;
        try {
            await cargarRenderer();
            if (!st.metricas || st.metricas.cineId !== c.id) {
                st.metricas = { cineId: c.id, d: await api(`/cines/${c.id}/metricas`, { headers: H() }) };
            }
        } catch (e) { return `<div style="${card}color:#b33;">${esc(e.message)}</div>`; }
        return `<div style="display:flex;justify-content:flex-end;margin-bottom:.6rem;">
                <button style="${btn2}" onclick="adminCarteleraPropia.actualizarMetricas()"><i class="fas fa-rotate"></i> Actualizar</button></div>`
            + MetricasVisitas.html(st.metricas.d, st.per, { tema: 'claro', onPeriodo: 'adminCarteleraPropia.elegirPeriodo' });
    }

    function elegirTab(t) { st.tab = t; st.metricas = null; render(); }
    function elegirPeriodo(p) { st.per = p; render(); }
    function actualizarMetricas() { st.metricas = null; render(); }

    // ---------- Premios y canjes del programa de visitas ----------
    async function apiV(path, opts = {}) {
        const r = await fetch(`${CONFIG.API_URL}/admin/visitas${path}`, { ...opts });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error || 'Error');
        return data;
    }

    const ESTADOS = {
        PENDIENTE: ['Pendiente', '#b36b00', '#fff4e0'], ENTREGADO: ['Entregado', '#1a7f4b', '#e6f6ed'],
        VENCIDO: ['Vencido', '#667', '#eef0f4'], ANULADO: ['Anulado', '#b33', '#fdeaea']
    };
    const fechaHora = s => s ? s.replace('T', ' ').slice(0, 16) : '—';
    const pesos = n => '$' + Math.round(n).toLocaleString('es-AR');

    async function seccionPremios(c) {
        if (!c) return `<div style="${card}">Elegí un cine para ver sus premios.</div>`;
        let premios = [], canjes = [];
        try {
            [premios, canjes] = await Promise.all([
                apiV(`/cines/${c.id}/premios`, { headers: H() }),
                apiV(`/cines/${c.id}/canjes`, { headers: H() })
            ]);
        } catch (e) { return `<div style="${card}color:#b33;">${esc(e.message)}</div>`; }
        st.premios = premios;

        const lista = premios.length ? premios.map(p => `<div style="border:1px solid #e3e8f0;border-radius:10px;padding:.7rem .8rem;margin-bottom:.5rem;${p.active ? '' : 'opacity:.75;'}">
              <div style="display:flex;justify-content:space-between;gap:.6rem;flex-wrap:wrap;align-items:center;">
                <div>
                  <b>${esc(p.name)}</b>
                  <span style="font-size:.78rem;padding:1px 8px;border-radius:10px;background:${p.active ? '#e6f6ed' : '#eef0f4'};color:${p.active ? '#1a7f4b' : '#667'};">${p.active ? 'Activo' : 'Inactivo'}</span>
                  <div style="font-size:.85rem;color:#566;margin-top:.2rem;">${p.visitsRequired} visitas · valor de referencia ${p.referenceValue != null ? pesos(p.referenceValue) : '—'} · Cinemarketer cubre ${p.coveredPercent}%</div>
                  ${p.description ? `<div style="font-size:.8rem;color:#778;margin-top:.2rem;">${esc(p.description)}</div>` : ''}
                </div>
                <div>
                  <button style="${btn2}" onclick="adminCarteleraPropia.formPremio(${p.id})">Editar</button>
                  <button style="${btn2}" onclick="adminCarteleraPropia.alternarPremio(${p.id})">${p.active ? 'Desactivar' : 'Activar'}</button>
                </div>
              </div></div>`).join('')
            : '<p style="color:#778;margin:0;">Este cine todavía no tiene premios cargados.</p>';

        const filas = canjes.length ? `<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:.85rem;">
              <tr style="text-align:left;color:#667;">
                <th style="padding:.4rem .3rem;font-weight:500;">Fecha</th><th style="font-weight:500;">Usuario</th><th style="font-weight:500;">Premio</th>
                <th style="font-weight:500;">Visitas</th><th style="font-weight:500;">Estado</th><th style="font-weight:500;">A cargo de Cinemarketer</th>
                <th style="font-weight:500;">Detalle</th><th></th></tr>
              ${canjes.map(x => {
                  const e = ESTADOS[x.status] || [x.status, '#667', '#eef0f4'];
                  const detalle = x.status === 'ENTREGADO' ? 'Entregado ' + fechaHora(x.deliveredAt)
                      : x.status === 'ANULADO' ? fechaHora(x.cancelledAt) + (x.cancelReason ? ' · ' + esc(x.cancelReason) : '') : '';
                  const cargo = x.referenceValue != null ? pesos(x.referenceValue * x.coveredPercent / 100) : '—';
                  return `<tr style="border-top:1px solid #e3e8f0;">
                      <td style="padding:.45rem .3rem;white-space:nowrap;">${fechaHora(x.createdAt)}</td>
                      <td>Usuario #${x.userId}</td><td>${esc(x.prizeName)}</td><td>${x.visitsUsed}</td>
                      <td><span style="font-size:.78rem;padding:1px 8px;border-radius:10px;background:${e[2]};color:${e[1]};">${e[0]}</span></td>
                      <td>${cargo}</td><td style="color:#667;">${detalle}</td>
                      <td>${x.status === 'PENDIENTE' ? `<button style="${btn2}" onclick="adminCarteleraPropia.formAnular(${x.id})">Anular</button>` : ''}</td></tr>`;
              }).join('')}</table></div>`
            : '<p style="color:#778;margin:0;">Todavía no hay canjes.</p>';

        return `<div style="${card}"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.7rem;">
                <strong>Premios de ${esc(c.name)}</strong>
                <button style="${btn}" onclick="adminCarteleraPropia.formPremio(null)"><i class="fas fa-plus"></i> Nuevo premio</button></div>
                ${lista}</div>
            <div style="${card}"><strong style="display:block;margin-bottom:.7rem;">Canjes (últimos 200)</strong>${filas}</div>`;
    }

    function formPremio(id) {
        const p = id ? st.premios.find(x => x.id === id) : { visitsRequired: 3, coveredPercent: 0 };
        const f = (k, label, v) => `<label style="display:block;margin-bottom:.6rem;font-size:.85rem;color:#445;">${label}
            <input id="pr_${k}" value="${esc(v ?? '')}" style="${css}"></label>`;
        modal(`<h3 style="margin-top:0;">${id ? 'Editar' : 'Nuevo'} premio</h3>
            ${f('name', 'Nombre (ej. Entrada gratis)', p.name)}
            ${f('description', 'Descripción (opcional)', p.description)}
            <div style="display:flex;gap:.6rem;">${f('visitsRequired', 'Visitas necesarias', p.visitsRequired)}${f('coveredPercent', '% que cubre Cinemarketer', p.coveredPercent)}</div>
            ${f('referenceValue', 'Valor de referencia de la entrada ($)', p.referenceValue)}
            ${id ? '' : '<div style="font-size:.8rem;color:#778;">El premio se crea inactivo. Se activa desde la lista.</div>'}
            <div style="text-align:right;margin-top:.8rem;">
              <button style="${btn2}" onclick="adminCarteleraPropia.cerrar()">Cancelar</button>
              <button style="${btn}" onclick="adminCarteleraPropia.guardarPremio(${id || 'null'})">Guardar</button></div>`);
    }

    async function guardarPremio(id) {
        const v = k => document.getElementById('pr_' + k).value.trim();
        const body = { name: v('name'), description: v('description'), visitsRequired: v('visitsRequired'),
            coveredPercent: v('coveredPercent'), referenceValue: v('referenceValue') };
        try {
            await apiV(id ? `/premios/${id}` : `/cines/${st.cine}/premios`,
                { method: id ? 'PUT' : 'POST', headers: HJ(), body: JSON.stringify(body) });
            cerrar(); toast('Premio guardado', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
    }

    async function alternarPremio(id) {
        const p = st.premios.find(x => x.id === id);
        if (!p.active && !confirm('Todavía no se puede entregar el canje en la puerta: los canjes que se generen van a quedar pendientes. ¿Activar igual?')) return;
        const body = { name: p.name, description: p.description, visitsRequired: p.visitsRequired,
            coveredPercent: p.coveredPercent, referenceValue: p.referenceValue, active: !p.active };
        try {
            await apiV(`/premios/${id}`, { method: 'PUT', headers: HJ(), body: JSON.stringify(body) });
            render();
        } catch (e) { toast(e.message, 'error'); }
    }

    function formAnular(id) {
        modal(`<h3 style="margin-top:0;">Anular canje</h3>
            <p style="font-size:.9rem;color:#445;">Las visitas vuelven a la persona. El motivo queda registrado.</p>
            <textarea id="an_motivo" rows="3" maxlength="200" placeholder="Motivo (obligatorio)" style="${css}"></textarea>
            <div style="text-align:right;margin-top:.8rem;">
              <button style="${btn2}" onclick="adminCarteleraPropia.cerrar()">Cancelar</button>
              <button style="${btn}" onclick="adminCarteleraPropia.anularCanje(${id})">Anular canje</button></div>`);
    }

    async function anularCanje(id) {
        const motivo = document.getElementById('an_motivo').value.trim();
        try {
            await apiV(`/canjes/${id}/anular`, { method: 'POST', headers: HJ(), body: JSON.stringify({ motivo }) });
            cerrar(); toast('Canje anulado', 'success'); render();
        } catch (e) { toast(e.message, 'error'); }
    }

    // ---------- Modal ----------
    function modal(inner) {
        cerrar();
        const o = document.createElement('div');
        o.id = 'cpModal';
        o.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:99999;display:flex;align-items:center;justify-content:center;padding:1rem;';
        o.innerHTML = `<div style="background:#fff;border-radius:14px;width:100%;max-width:520px;max-height:90vh;overflow:auto;padding:1.3rem;">${inner}</div>`;
        document.body.appendChild(o);
    }
    function cerrar() { document.getElementById('cpModal')?.remove(); }

    return { init, elegirCine, formCine, guardarCine, formPelicula, guardarPelicula, quitarPelicula,
        buscarAgenda, usarDeAgenda, buscarTmdb, usarDeTmdb,
        personal, crearPersonal, cambiarTipo, alternarActivo, reiniciarClave,
        formLote, guardarLote, semana, copiarSemana, borrarFuncion, cerrar,
        elegirTab, elegirPeriodo, actualizarMetricas,
        formPremio, guardarPremio, alternarPremio, formAnular, anularCanje };
})();