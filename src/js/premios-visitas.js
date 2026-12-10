// ==============================================
// PREMIOS POR VISITAS (lado de la persona)
// ==============================================
// Muestra, por cada cine donde la persona tiene visitas, su avance hacia los premios y deja canjear.
// El premio se retira en el cine mostrando la credencial.
// Depende de: CONFIG.API_URL (config.js), el token en localStorage y los estilos de credencial.css.

(function () {
    let datos = null;
    let mensaje = null;      // { ok, texto }
    let ocupado = false;

    const ESTADO = { PENDIENTE: 'Pendiente de retiro', ENTREGADO: 'Entregado', VENCIDO: 'Vencido', ANULADO: 'Anulado' };

    const esc = t => String(t ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const auth = () => ({ 'Authorization': `Bearer ${localStorage.getItem('token')}` });
    const fecha = iso => { if (!iso) return ''; const p = iso.slice(0, 10).split('-'); return `${p[2]}/${p[1]}`; };

    function estilos() {
        if (document.getElementById('premiosVisitasEstilos')) return;
        const s = document.createElement('style');
        s.id = 'premiosVisitasEstilos';
        s.textContent = `
            #premiosOverlay.cred-overlay--abierto { justify-content: flex-start; }
            .prem-cine { background:#fff; color:#1a1a1a; border-radius:18px; padding:14px; margin-bottom:12px; width:100%; box-sizing:border-box; box-shadow:0 16px 40px rgba(0,0,0,.45); }
            .prem-cab { display:flex; gap:10px; align-items:center; margin-bottom:6px; }
            .prem-logo { width:42px; height:42px; border-radius:10px; object-fit:contain; background:#f1f1f5; flex-shrink:0; }
            .prem-logo--ini { display:flex; align-items:center; justify-content:center; font-size:20px; }
            .prem-cine-nombre { font-weight:700; font-size:15px; line-height:1.2; }
            .prem-cine-sub { font-size:12px; color:#6b6f7a; }
            .prem-premio { border-top:1px solid #ececf1; padding:10px 0; }
            .prem-premio-top { display:flex; justify-content:space-between; gap:8px; font-size:14px; }
            .prem-barra { height:8px; border-radius:4px; background:#ececf1; margin:8px 0; }
            .prem-barra div { height:100%; border-radius:4px; background:#e50914; }
            .prem-desc { font-size:12px; color:#6b6f7a; margin-bottom:6px; }
            .prem-falta { font-size:12px; color:#6b6f7a; }
            .prem-btn { width:100%; height:42px; border:none; border-radius:10px; background:#e50914; color:#fff; font-weight:700; font-size:14px; cursor:pointer; }
            .prem-pend { font-size:12px; font-weight:600; color:#b36b00; background:#fff4e0; border-radius:8px; padding:8px 10px; }
            .prem-hist { margin-top:8px; font-size:12px; color:#6b6f7a; border-top:1px solid #ececf1; padding-top:8px; }
            .prem-hist div { margin-top:2px; }
            .prem-msg { border-radius:10px; padding:10px 12px; font-size:13px; margin-bottom:12px; width:100%; box-sizing:border-box; }
            .prem-msg--ok { background:#e6f6ed; color:#14683f; }
            .prem-msg--err { background:#fdeaea; color:#a1121b; }
            .prem-vacio { color:#b9bccb; text-align:center; font-size:14px; padding:24px 8px; line-height:1.5; }
        `;
        document.head.appendChild(s);
    }

    function asegurarOverlay() {
        let o = document.getElementById('premiosOverlay');
        if (o) return o;
        o = document.createElement('div');
        o.id = 'premiosOverlay';
        o.className = 'cred-overlay';
        o.innerHTML = `
            <div class="cred-barra">
                <span class="cred-barra-titulo">Mis premios del cine</span>
                <button type="button" class="cred-cerrar" aria-label="Cerrar" onclick="window.PremiosVisitas.cerrar()">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="cred-contenido" id="premiosContenido"></div>`;
        o.addEventListener('click', e => { if (e.target === o) cerrar(); });
        document.body.appendChild(o);
        return o;
    }

    function tarjetaCine(c) {
        const logo = c.logoUrl
            ? `<img class="prem-logo" src="${esc(c.logoUrl)}" alt="">`
            : '<div class="prem-logo prem-logo--ini" aria-hidden="true">🎬</div>';

        const premios = c.premios.length ? c.premios.map(p => {
            const tiene = Math.min(p.visitasDisponibles, p.visitasRequeridas);
            const pct = Math.round(tiene / p.visitasRequeridas * 100);
            const falta = p.visitasRequeridas - p.visitasDisponibles;
            let accion;
            if (p.pendiente) {
                accion = '<div class="prem-pend">Ya lo canjeaste. Presentate en el cine con tu credencial para retirarlo.</div>';
            } else if (p.puedeCanjear) {
                accion = `<button type="button" class="prem-btn" onclick="window.PremiosVisitas.canjear(${p.premioId})">Canjear</button>`;
            } else {
                accion = `<div class="prem-falta">${falta === 1 ? 'Te falta 1 visita' : `Te faltan ${falta} visitas`}</div>`;
            }
            return `
                <div class="prem-premio">
                    <div class="prem-premio-top"><b>${esc(p.nombre)}</b><span>${tiene} / ${p.visitasRequeridas}</span></div>
                    <div class="prem-barra"><div style="width:${pct}%"></div></div>
                    ${p.descripcion ? `<div class="prem-desc">${esc(p.descripcion)}</div>` : ''}
                    ${accion}
                </div>`;
        }).join('') : '<div class="prem-falta" style="padding:8px 0;">Este cine todavía no tiene premios disponibles.</div>';

        const hist = c.canjes.length
            ? `<div class="prem-hist"><b>Tus canjes</b>${c.canjes.map(x =>
                `<div>${esc(x.premio)} · ${ESTADO[x.estado] || esc(x.estado)} · ${fecha(x.creado)}</div>`).join('')}</div>`
            : '';

        return `
            <div class="prem-cine">
                <div class="prem-cab">
                    ${logo}
                    <div>
                        <div class="prem-cine-nombre">${esc(c.cine)}</div>
                        <div class="prem-cine-sub">${c.visitas} ${c.visitas === 1 ? 'visita' : 'visitas'} en total · ${c.visitasDisponibles} sin canjear</div>
                    </div>
                </div>
                ${premios}${hist}
            </div>`;
    }

    function pintar() {
        const cont = document.getElementById('premiosContenido');
        if (!cont) return;
        const msg = mensaje ? `<div class="prem-msg ${mensaje.ok ? 'prem-msg--ok' : 'prem-msg--err'}">${esc(mensaje.texto)}</div>` : '';
        const cuerpo = datos && datos.length
            ? datos.map(tarjetaCine).join('')
            : '<div class="prem-vacio">Todavía no tenés visitas registradas en ningún cine. Cuando escaneen tu credencial en la puerta de un cine con programa de visitas, vas a ver acá tu avance.</div>';
        cont.innerHTML = msg + cuerpo;
    }

    async function cargar() {
        const cont = document.getElementById('premiosContenido');
        cont.innerHTML = '<div class="cred-cargando"><i class="fas fa-spinner fa-spin"></i><span>Cargando tus premios…</span></div>';
        try {
            const r = await fetch(`${CONFIG.API_URL}/premios-visitas/mis-cines`, { headers: auth(), cache: 'no-store' });
            if (r.status === 401) { cont.innerHTML = '<div class="prem-vacio">Tu sesión venció. Volvé a iniciar sesión.</div>'; return; }
            if (!r.ok) throw new Error('http ' + r.status);
            datos = await r.json();
            pintar();
        } catch (e) {
            cont.innerHTML = '<div class="prem-vacio">No pudimos cargar tus premios. Intentá de nuevo en un rato.</div>';
        }
    }

    function buscarPremio(id) {
        for (const c of datos || []) for (const p of c.premios) if (p.premioId === id) return p;
        return null;
    }

    async function canjear(id) {
        if (ocupado) return;
        const p = buscarPremio(id);
        if (!p) return;
        if (!window.confirm(`¿Canjear "${p.nombre}"? Se descuentan ${p.visitasRequeridas} visitas y después lo retirás en el cine con tu credencial.`)) return;
        ocupado = true;
        try {
            const r = await fetch(`${CONFIG.API_URL}/premios-visitas/premios/${id}/canjear`, { method: 'POST', headers: auth() });
            const d = await r.json().catch(() => ({}));
            mensaje = r.ok
                ? { ok: true, texto: '¡Listo! Presentate en el cine con tu credencial para retirar tu premio.' }
                : { ok: false, texto: d.message || 'No se pudo canjear. Intentá de nuevo.' };
        } catch (e) {
            mensaje = { ok: false, texto: 'No pudimos conectarnos. Revisá tu conexión.' };
        }
        ocupado = false;
        await cargar();
    }

    function abrir() {
        estilos();
        const o = asegurarOverlay();
        mensaje = null;
        o.classList.add('cred-overlay--abierto');
        cargar();
    }

    function cerrar() {
        const o = document.getElementById('premiosOverlay');
        if (o) o.classList.remove('cred-overlay--abierto');
    }

    window.PremiosVisitas = { abrir, cerrar, canjear, cargar };
})();