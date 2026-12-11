// ==============================================
// metricas-visitas.js — dibuja las métricas del programa de visitas.
// Lo usan el admin de Cinemarketer (tema claro) y el panel del cine (tema oscuro).
// ==============================================
window.MetricasVisitas = (() => {
    const PERIODOS = { hoy: 'Hoy', '7d': '7 días', '30d': '30 días', total: 'Total' };
    const DIAS_CORTO = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
    const TEMAS = {
        claro: '--mv-card:#fff;--mv-borde:#e3e8f0;--mv-suave:#667;--mv-kpi:#f5f7fb;--mv-acento:#1a3a6b;--mv-acento-fondo:#eef2f9;--mv-vacio:#e9edf4;--mv-texto:#1a1f36;--mv-celda-texto:#fff;',
        oscuro: '--mv-card:#15172b;--mv-borde:#2a2d4d;--mv-suave:#9aa0c3;--mv-kpi:#1d2040;--mv-acento:#4cd47a;--mv-acento-fondo:#1f3a2c;--mv-vacio:#2a2d4d;--mv-texto:#fff;--mv-celda-texto:#0d0e1a;'
    };

    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const vacio = '<p style="margin:0;font-size:.85rem;color:var(--mv-suave);">Sin datos todavía.</p>';
    const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);

    const tarjeta = (titulo, cuerpo) => `<div style="background:var(--mv-card);border:1px solid var(--mv-borde);border-radius:12px;padding:.9rem 1rem;">
        <div style="font-size:.8rem;color:var(--mv-suave);margin-bottom:.6rem;">${titulo}</div>${cuerpo}</div>`;
    const barra = pct => `<div style="height:8px;background:var(--mv-vacio);border-radius:4px;"><div style="width:${Math.max(0, Math.min(100, pct))}%;height:100%;background:var(--mv-acento);border-radius:4px;"></div></div>`;
    const kpi = (etiqueta, valor, sub) => `<div style="background:var(--mv-kpi);border-radius:10px;padding:.7rem .8rem;">
        <div style="font-size:.75rem;color:var(--mv-suave);">${etiqueta}</div>
        <div style="font-size:1.6rem;font-weight:600;line-height:1.3;">${valor}</div>
        <div style="font-size:.75rem;color:var(--mv-suave);min-height:1em;">${sub || ''}</div></div>`;
    const seccion = (letra, texto) => `<div style="margin:1.5rem 0 .7rem;font-weight:600;display:flex;align-items:center;gap:.5rem;">
        <span style="background:var(--mv-acento-fondo);color:var(--mv-acento);border-radius:4px;padding:1px 8px;font-size:.8rem;">${letra}</span>${texto}</div>`;
    const grilla = cuerpo => `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:.8rem;">${cuerpo}</div>`;
    const dato = n => `<div style="font-size:1.6rem;font-weight:600;">${n}</div>`;

    function variacion(v, prev) {
        if (prev == null) return '';
        if (!prev) return v ? 'sin período anterior' : '';
        const d = Math.round((v - prev) / prev * 100);
        return (d >= 0 ? '+' : '') + d + '% vs. anterior';
    }

    /**
     * m: respuesta de /metricas. per: 'hoy' | '7d' | '30d' | 'total'.
     * opts.tema: 'claro' | 'oscuro'. opts.onPeriodo: nombre de la función global a llamar al tocar un período.
     */
    function html(m, per, opts = {}) {
        const p = m.periodos[per] || m.periodos['30d'];
        const pr = m.premios || {};

        const chips = Object.entries(PERIODOS).map(([k, v]) => {
            const on = k === per;
            return `<button onclick="${opts.onPeriodo}('${k}')" style="border:1px solid ${on ? 'var(--mv-acento)' : 'var(--mv-borde)'};background:${on ? 'var(--mv-acento-fondo)' : 'transparent'};color:${on ? 'var(--mv-acento)' : 'var(--mv-suave)'};border-radius:16px;padding:.3rem .8rem;cursor:pointer;font-size:.85rem;">${v}</button>`;
        }).join('');

        const frase = p.visitas
            ? `En el período se registraron <b>${p.visitas} visitas</b> de <b>${p.personas} personas</b>. El ${p.pctRecurrentes}% ya había venido antes.`
            : 'Todavía no hay visitas registradas en el período. Las métricas se completan solas a medida que se escanean credenciales.';

        const lectura = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.6rem;">
            ${kpi('Visitas', p.visitas, variacion(p.visitas, p.visitasPrevias))}
            ${kpi('Personas distintas', p.personas)}
            ${kpi('Recurrentes', p.pctRecurrentes + '%', 'de las personas')}
            ${kpi('Visitas por función', String(p.visitasPorFuncion).replace('.', ','), 'promedio')}
            ${kpi('Canjes entregados', pr.entregados || 0, 'en total')}</div>
            <p style="margin:.8rem 0 0;line-height:1.6;">${frase}</p>`;

        // ---- A. Actividad ----
        const maxSem = Math.max(1, ...m.semanas);
        const semanas = `<div style="display:flex;align-items:flex-end;gap:6px;height:84px;border-bottom:1px solid var(--mv-borde);">${m.semanas.map((x, i) =>
                `<div title="${x} visitas" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;">
                    <span style="font-size:.7rem;color:var(--mv-suave);line-height:1.2;">${x}</span>
                    <div style="width:100%;height:${Math.max(2, Math.round(x / maxSem * 60))}px;background:${i === 7 ? 'var(--mv-acento)' : 'var(--mv-vacio)'};border-radius:3px 3px 0 0;"></div></div>`).join('')}</div>
               <div style="display:flex;justify-content:space-between;font-size:.7rem;color:var(--mv-suave);margin-top:4px;"><span>hace 8 semanas</span><span>esta semana</span></div>
               <div style="font-size:.75rem;color:var(--mv-suave);margin-top:6px;">Cada barra es una semana (lunes a domingo) y el número es la cantidad de visitas registradas.</div>`;

        const maxHeat = Math.max(1, ...p.heat[0], ...p.heat[1]);
        const celda = x => `<div title="${x} visitas" style="background:${x ? `color-mix(in srgb,var(--mv-acento) ${Math.round(60 + 40 * x / maxHeat)}%,var(--mv-kpi))` : 'var(--mv-kpi)'};color:var(--mv-celda-texto);font-weight:600;border-radius:4px;height:28px;display:flex;align-items:center;justify-content:center;font-size:.75rem;">${x || ''}</div>`;
        const heat = p.visitas
            ? `<div style="display:grid;grid-template-columns:48px repeat(7,1fr);gap:4px;align-items:center;font-size:.7rem;color:var(--mv-suave);">
                <span></span>${DIAS_CORTO.map(d => `<span style="text-align:center;">${d}</span>`).join('')}
                <span>Tarde</span>${p.heat[0].map(celda).join('')}
                <span>Noche</span>${p.heat[1].map(celda).join('')}</div>`
            : vacio;

        const escaneadores = p.escaneadores.length
            ? p.escaneadores.map(e => `<div style="display:flex;justify-content:space-between;font-size:.85rem;margin-bottom:6px;"><span>${esc(e.nombre)}</span><span style="color:var(--mv-suave);">${e.visitas} visitas</span></div>`).join('')
            : vacio;

        const seccionA = seccion('A', 'Actividad del programa') + grilla(
            tarjeta('Visitas por semana (últimas 8)', semanas) +
            tarjeta('Cuándo viene el público (por día y franja)', heat) +
            tarjeta('Visitas por escaneador', escaneadores) +
            tarjeta('Días con actividad (últimos 30 días)', m.diasActivos30
                ? `${dato(m.diasActivos30)}<span style="font-size:.8rem;color:var(--mv-suave);">de 30 días</span>` : vacio));

        // ---- B. Público ----
        const nr = p.personas
            ? `<div style="display:flex;height:12px;border-radius:6px;overflow:hidden;"><div style="width:${p.pctNuevos}%;background:var(--mv-vacio);"></div><div style="width:${p.pctRecurrentes}%;background:var(--mv-acento);"></div></div>
               <div style="display:flex;justify-content:space-between;font-size:.8rem;margin-top:6px;"><span style="color:var(--mv-suave);">Nuevos ${p.pctNuevos}%</span><span style="color:var(--mv-acento);">Recurrentes ${p.pctRecurrentes}%</span></div>`
            : vacio;

        const ret = m.retencion.base
            ? `${dato(m.retencion.porcentaje + '%')}<span style="font-size:.8rem;color:var(--mv-suave);">volvió dentro de 30 días · base de ${m.retencion.base} personas${m.retencion.base < 30 ? ' (muestra chica)' : ''}</span>`
            : `<p style="margin:0;font-size:.85rem;color:var(--mv-suave);">Todavía no hay personas con más de 30 días desde su primera visita.</p>`;

        const etiquetas = ['1 visita', '2 visitas', '3 a 4 visitas', '5 o más visitas'];
        const hist = p.personas
            ? p.historial.map((x, i) => {
                const pct = Math.round(x / p.personas * 100);
                return `<div title="${x} personas" style="display:grid;grid-template-columns:100px 1fr 40px;gap:8px;align-items:center;font-size:.75rem;margin-bottom:6px;"><span style="color:var(--mv-suave);">${etiquetas[i]}</span>${barra(pct)}<span style="text-align:right;">${pct}%</span></div>`;
            }).join('')
            : vacio;

        const cerca = pr.disponible && pr.cercaDelPremio != null
            ? `${dato(pr.cercaDelPremio)}<span style="font-size:.8rem;color:var(--mv-suave);">personas a una visita del premio</span>`
            : `<p style="margin:0;font-size:.85rem;color:var(--mv-suave);">Sin premios configurados todavía.</p>`;

        const seccionB = seccion('B', 'Público') + grilla(
            tarjeta('Nuevos y recurrentes', nr) +
            tarjeta('Retención a 30 días', ret) +
            tarjeta('Personas por cantidad de visitas (% del total de personas)', hist) +
            tarjeta('Cerca del premio', cerca) +
            tarjeta('Personas dormidas (más de 30 días sin venir)', m.dormidos ? dato(m.dormidos) : vacio));

        // ---- C. Programación y contenido ----
        const pelis = p.peliculas.length
            ? `<table style="width:100%;font-size:.85rem;border-collapse:collapse;">
                <tr style="color:var(--mv-suave);text-align:left;"><th style="font-weight:400;padding:4px 0;">Película</th><th style="font-weight:400;text-align:right;">Visitas</th><th style="font-weight:400;text-align:right;">Recurrentes</th></tr>
                ${p.peliculas.map(x => `<tr style="border-top:1px solid var(--mv-borde);"><td style="padding:6px 0;">${esc(x.titulo)}</td><td style="text-align:right;">${x.visitas}</td><td style="text-align:right;">${x.recurrentes}</td></tr>`).join('')}</table>`
            : vacio;

        const generos = p.generos.length
            ? p.generos.map(g => `<div style="display:grid;grid-template-columns:90px 1fr 38px;gap:8px;align-items:center;font-size:.75rem;margin-bottom:6px;"><span style="color:var(--mv-suave);">${esc(g.nombre)}</span>${barra(g.porcentaje)}<span style="text-align:right;">${g.porcentaje}%</span></div>`).join('')
            : vacio;

        const mejor = p.mejorMomento
            ? `<p style="margin:0;"><b>${mayus(p.mejorMomento.dia)} a la ${p.mejorMomento.franja}</b></p>
               <p style="margin:.3rem 0 0;font-size:.85rem;color:var(--mv-suave);">${p.mejorMomento.visitas} de ${p.visitas} visitas del período (${Math.round(p.mejorMomento.visitas / p.visitas * 100)}%). Tarde: funciones antes de las 19; noche: desde las 19.${p.visitas < 10 ? ' Son pocas visitas todavía: no alcanza para hablar de un patrón.' : ''}</p>`
            : vacio;

        const seccionC = seccion('C', 'Programación y contenido') + grilla(
            tarjeta('Películas que más convocan', pelis) +
            tarjeta('Géneros (% de las visitas)', generos) +
            tarjeta('Día y franja con más visitas', mejor));

        // ---- D. Premios y canjes ----
        const porPremio = (pr.porPremio || []).length
            ? pr.porPremio.map(x => `<div style="display:flex;justify-content:space-between;font-size:.85rem;margin-bottom:6px;"><span>${esc(x.nombre)}</span><span style="color:var(--mv-suave);">${x.canjes} canjes</span></div>`).join('')
            : `<p style="margin:0;font-size:.85rem;color:var(--mv-suave);">Todavía no hay canjes. Esta sección se completa cuando el cine tenga premios configurados.</p>`;

        const seccionD = seccion('D', 'Premios y canjes') +
            `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.6rem;margin-bottom:.8rem;">
                ${kpi('Generados', pr.generados || 0)}${kpi('Entregados', pr.entregados || 0)}${kpi('Pendientes', pr.pendientes || 0)}${kpi('Vencidos', pr.vencidos || 0)}</div>` +
            grilla(tarjeta('Canjes por premio', porPremio));

        // ---- E. Perfil del público ----
        const pu = m.publico;
        const sinDato = n => n > 0 ? `<div style="font-size:.7rem;color:var(--mv-suave);margin-top:6px;">${n}% sin dato</div>` : '';
        const fila = (nombre, pct, ancho) => `<div style="display:grid;grid-template-columns:${ancho}px 1fr 38px;gap:8px;align-items:center;font-size:.75rem;margin-bottom:6px;"><span title="${esc(nombre)}" style="color:var(--mv-suave);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(nombre)}</span>${barra(pct)}<span style="text-align:right;">${pct}%</span></div>`;
        let seccionE = '';
        if (pu) {
            const titulo = seccion('E', 'Perfil del público');
            if (!pu.habilitado) {
                seccionE = titulo + `<div style="background:var(--mv-card);border:1px solid var(--mv-borde);border-radius:12px;padding:.9rem 1rem;font-size:.85rem;color:var(--mv-suave);line-height:1.5;">
                    El perfil del público se habilita con ${pu.minimo} personas distintas, para que ningún dato permita reconocer a alguien. Hoy: <b style="color:var(--mv-texto);">${pu.personas}</b>.</div>`;
            } else {
                const z = pu.zona, e = pu.edad, g = pu.gusto;
                const zonaHtml = fila('De ' + (z.ciudad || 'la ciudad'), z.pctCiudad, 110)
                    + fila('Resto de la provincia', z.pctProvincia, 110)
                    + fila('Otras provincias', z.pctOtras, 110)
                    + (z.localidades.length
                        ? `<div style="font-size:.75rem;color:var(--mv-suave);margin:10px 0 6px;">Localidades de origen</div>` + z.localidades.map(l => fila(l.nombre, l.porcentaje, 110)).join('')
                        : '')
                    + sinDato(z.pctSinDato);
                const edadHtml = e.rangos.map(r => fila(r.rango, r.porcentaje, 90)).join('') + sinDato(e.pctSinDato);

                // Se compara el género favorito del público con los géneros de las películas vistas (total histórico).
                const prog = {};
                ((m.periodos.total && m.periodos.total.generos) || []).forEach(x => { prog[String(x.nombre).toLowerCase()] = x.porcentaje; });
                let mayorBrecha = null;
                const gustoHtml = g.generos.map(x => {
                    const enPantalla = prog[String(x.genero).toLowerCase()];
                    if (x.genero !== 'Otros') {
                        const brecha = x.porcentaje - (enPantalla || 0);
                        if (!mayorBrecha || brecha > mayorBrecha.brecha) mayorBrecha = { genero: x.genero, publico: x.porcentaje, pantalla: enPantalla || 0, brecha };
                    }
                    const sub = x.genero === 'Otros' ? ''
                        : `<div style="font-size:.7rem;color:var(--mv-suave);margin:-3px 0 8px 98px;">${enPantalla != null ? `En pantalla: ${enPantalla}% de las visitas` : 'No aparece entre las visitas registradas'}</div>`;
                    return fila(x.genero, x.porcentaje, 90) + sub;
                }).join('') + sinDato(g.pctSinDato);
                const lectura2 = mayorBrecha && mayorBrecha.brecha >= 10
                    ? `<p style="margin:.6rem 0 0;font-size:.8rem;line-height:1.5;">Al <b>${mayorBrecha.publico}%</b> del público le gusta más <b>${esc(mayorBrecha.genero)}</b>, pero solo representa el <b>${mayorBrecha.pantalla}%</b> de las visitas.</p>`
                    : '';

                seccionE = titulo
                    + `<div style="font-size:.75rem;color:var(--mv-suave);margin:-.3rem 0 .7rem;">Sobre las ${pu.personas} personas que visitaron el cine alguna vez (no depende del período elegido). Solo porcentajes.</div>`
                    + grilla(
                        tarjeta('De dónde viene el público', zonaHtml) +
                        tarjeta('Edad', edadHtml) +
                        tarjeta('Género favorito del público (según su ADN cinéfilo)', gustoHtml + lectura2));
            }
        }

        return `<div style="${TEMAS[opts.tema] || TEMAS.claro}color:var(--mv-texto);">
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:.9rem;">${chips}</div>
            ${lectura}${seccionA}${seccionB}${seccionC}${seccionD}${seccionE}</div>`;
    }

    return { html };
})();