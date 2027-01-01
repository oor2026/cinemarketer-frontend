/* =====================================================================================================================
   puntos-vuelo.js — El aviso «Sumaste +N puntos» sube hasta el ícono de monedas del header

   · Cuando aparece el aviso de puntos (el de siempre, .puntos-flotantes), se lo reemplaza por una copia que: aparece,
     se queda un instante y luego VUELA hasta las monedas del header, achicándose.
   · Al llegar, el ícono de monedas hace un rebote y aparece un «+N» chiquito ahí mismo: da la sensación de que se suma ahí.
   · Es independiente de feed-films.js / feed-series.js: solo mira cuándo el aviso entra al documento. Si no hay ícono de
     monedas a la vista (o el dispositivo pide menos animaciones), el aviso se comporta como siempre.

   Para desactivarlo:  window.puntosVueloNuevo = false
   ===================================================================================================================== */
(function () {
    'use strict';
    if (window._puntosVueloCargado) return;
    window._puntosVueloCargado = true;

    var T_ENTRADA = 320;     // aparece
    var T_PAUSA = 450;       // se queda quieto, para que se lea
    var T_VUELO = 750;       // viaja hasta las monedas

    function reducir() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    // El ícono de monedas visible del header (en celular es el de «dash-puntos-mobile»)
    function destino() {
        var sel = ['#dashPuntosMobile .fa-coins', '.dash-puntos-mobile .fa-coins', 'header .fa-coins', '.dash-header .fa-coins', 'nav .fa-coins', '.navbar .fa-coins'];
        for (var i = 0; i < sel.length; i++) {
            var lista = document.querySelectorAll(sel[i]);
            for (var j = 0; j < lista.length; j++) {
                var r = lista[j].getBoundingClientRect();
                if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth) return lista[j];
            }
        }
        return null;
    }

    function centro(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

    // Rebote del ícono + «+N» chiquito al lado del contador
    function llegada(icono, texto) {
        try {
            icono.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.45)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 480, easing: 'ease-out' });
            var valor = icono.parentNode && icono.parentNode.querySelector('.dash-puntos-valor');
            if (valor) valor.animate([{ color: 'inherit' }, { color: '#f5a623', offset: 0.35 }, { color: 'inherit' }], { duration: 700 });
        } catch (e) {}
        var r = icono.getBoundingClientRect(), c = centro(r);
        var chip = document.createElement('div');
        chip.className = 'pv-chip';
        chip.textContent = texto;
        chip.style.cssText = 'position:fixed;left:' + c.x + 'px;top:' + (r.bottom + 4) + 'px;z-index:1000002;pointer-events:none;' +
            'font:800 11px/1 inherit;color:#fff;background:#2e7d32;padding:3px 7px;border-radius:99px;box-shadow:0 2px 8px rgba(0,0,0,.25);';
        document.body.appendChild(chip);
        try {
            var a = chip.animate([
                { opacity: 0, transform: 'translate(-50%, -6px) scale(.6)' },
                { opacity: 1, transform: 'translate(-50%, 0) scale(1.05)', offset: 0.25 },
                { opacity: 1, transform: 'translate(-50%, 0) scale(1)', offset: 0.7 },
                { opacity: 0, transform: 'translate(-50%, 8px) scale(1)' }
            ], { duration: 1100, easing: 'ease-out' });
            a.onfinish = function () { if (chip.parentNode) chip.parentNode.removeChild(chip); };
        } catch (e) { setTimeout(function () { if (chip.parentNode) chip.parentNode.removeChild(chip); }, 1100); }
    }

    function volar(orig) {
        if (window.puntosVueloNuevo === false || reducir() || !orig.animate) return;
        if (orig.classList.contains('puntos-flotantes-neg')) return;          // restar puntos no «se suma» en ningún lado
        var dest = destino();
        if (!dest) return;

        var m = /(\d[\d.,]*)/.exec(orig.textContent || '');
        var texto = '+' + (m ? m[1] : '');

        // Copia propia: el original sigue con su animación de CSS y con su remove() programado; se lo saca de en medio
        var el = orig.cloneNode(true);
        el.setAttribute('data-pv', '1');                  // marca: la copia no se vuelve a procesar
        el.style.animation = 'none';
        el.style.opacity = '0';
        el.style.zIndex = '1000002';
        el.style.transform = 'translate(-50%, 0)';
        el.style.willChange = 'transform, opacity';
        el.style.transformOrigin = 'center center';
        if (orig.parentNode) orig.parentNode.removeChild(orig);
        document.body.appendChild(el);

        var entrada = el.animate([
            { opacity: 0, transform: 'translate(-50%, 8px) scale(.85)' },
            { opacity: 1, transform: 'translate(-50%, -14px) scale(1)' }
        ], { duration: T_ENTRADA, easing: 'ease-out', fill: 'forwards' });

        entrada.onfinish = function () {
            setTimeout(function () {
                var d = destino() || dest;                       // por si el header cambió mientras tanto
                var r = el.getBoundingClientRect(), dr = d.getBoundingClientRect();
                var a = centro(r), b = centro(dr);
                var dx = b.x - a.x, dy = b.y - a.y;
                var vuelo = el.animate([
                    { opacity: 1, transform: 'translate(-50%, -14px) scale(1)' },
                    { opacity: 1, transform: 'translate(calc(-50% + ' + (dx * 0.8) + 'px), calc(-14px + ' + (dy * 0.8) + 'px)) scale(.5)', offset: 0.8 },
                    { opacity: 0, transform: 'translate(calc(-50% + ' + dx + 'px), calc(-14px + ' + dy + 'px)) scale(.18)' }
                ], { duration: T_VUELO, easing: 'cubic-bezier(.55, .05, .35, 1)', fill: 'forwards' });
                vuelo.onfinish = function () {
                    if (el.parentNode) el.parentNode.removeChild(el);
                    llegada(d, texto);
                };
            }, T_PAUSA);
        };
    }

    function iniciar() {
        new MutationObserver(function (muts) {
            for (var i = 0; i < muts.length; i++) {
                var nodos = muts[i].addedNodes;
                for (var j = 0; j < nodos.length; j++) {
                    var n = nodos[j];
                    if (n.nodeType === 1 && n.classList && n.classList.contains('puntos-flotantes') && !n.hasAttribute('data-pv')) volar(n);
                }
            }
        }).observe(document.body, { childList: true });
    }

    window._puntosVuelo = { volar: volar, destino: destino };

    if (document.body) iniciar(); else document.addEventListener('DOMContentLoaded', iniciar);
})();
