// ==============================================
// admin-premios-premium.js - Gestión de premios y sorteos premium
// ==============================================

const adminPremiosPremium = {

    premios: [],
    datosActuales: [],
    paginaActual: 1,
    porPagina: 10,
    editandoId: null,
    imagenPendiente: null,
    filtroEstado: 'todos',
    filtroTipo: 'todos',

    // ------------------------------------------
    // INIT
    // ------------------------------------------
    async init() {
        await this.cargarPremios();
    },

    // ------------------------------------------
    // CARGAR PREMIOS PREMIUM
    // ------------------------------------------
    async cargarPremios() {
        const tbody = document.getElementById('tablaPremiosPremiumBody');
        if (!tbody) return;
        tbody.innerHTML = `<tr><td colspan="8" class="loading-row"><i class="fas fa-spinner fa-spin"></i> Cargando...</td></tr>`;

        try {
            const response = await fetch(`${CONFIG.API_URL}/admin/premium/rewards`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) throw new Error(`Error ${response.status}`);
            this.premios = await response.json();
            this.paginaActual = 1;
            this.aplicarFiltros();
            this.actualizarStats();
        } catch (error) {
            tbody.innerHTML = `<tr><td colspan="8" class="loading-row" style="color:#e50914;">Error al cargar los premios premium</td></tr>`;
        }
    },

    // ------------------------------------------
    // FILTROS
    // ------------------------------------------
    aplicarFiltros() {
        let resultado = this.premios;

        if (this.filtroEstado === 'activos')   resultado = resultado.filter(p => p.active);
        if (this.filtroEstado === 'inactivos') resultado = resultado.filter(p => !p.active);

        if (this.filtroTipo === 'SORTEO')      resultado = resultado.filter(p => p.type === 'SORTEO');
        if (this.filtroTipo === 'CANJEABLE')   resultado = resultado.filter(p => p.type === 'CANJEABLE');
        if (this.filtroTipo === 'DESCUENTO')   resultado = resultado.filter(p => p.type === 'DESCUENTO');
        if (this.filtroTipo === 'EXPERIENCIA') resultado = resultado.filter(p => p.type === 'EXPERIENCIA');

        this.datosActuales = resultado;
        this.paginaActual  = 1;
        this.renderTabla();
    },

    filtrarPorEstado(valor) {
        this.filtroEstado = valor;
        this.aplicarFiltros();
    },

    filtrarPorTipo(valor) {
        this.filtroTipo = valor;
        this.aplicarFiltros();
    },

    // ------------------------------------------
    // RENDER TABLA
    // ------------------------------------------
    renderTabla() {
        const tbody = document.getElementById('tablaPremiosPremiumBody');
        if (!tbody) return;

        const premios      = this.datosActuales;
        const totalPaginas = Math.ceil(premios.length / this.porPagina);
        this.paginaActual  = Math.max(1, Math.min(this.paginaActual, totalPaginas || 1));
        const inicio       = (this.paginaActual - 1) * this.porPagina;
        const slice        = premios.slice(inicio, inicio + this.porPagina);

        if (premios.length === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="loading-row">No hay premios premium que coincidan con los filtros</td></tr>`;
            this.renderPaginacion();
            return;
        }

        tbody.innerHTML = slice.map(p => {
            // NEW
            const tipo = p.type === 'SORTEO'      ? '🎲 Sorteo'
                       : p.type === 'CANJEABLE'   ? '⭐ Premio'
                       : p.type === 'DESCUENTO'   ? '🏷️ Descuento'
                       : p.type === 'EXPERIENCIA' ? '🎟️ Experiencia'
                       : '⭐ Premio';
            const estado = p.active ? '<span class="badge-activo">Activo</span>' : '<span class="badge-inactivo">Inactivo</span>';
            const puntos = p.type === 'SORTEO' ? '—' : `${p.pointsRequired} pts`;
            const fechaSorteo = p.type === 'SORTEO' && p.drawDate
                ? new Date(p.drawDate).toLocaleDateString('es-AR', { day:'numeric', month:'short', year:'numeric' })
                : '—';
            const imagen = p.imageUrl
                ? `<img src="${p.imageUrl}" style="width:40px;height:40px;object-fit:cover;border-radius:6px;">`
                : `<div style="width:40px;height:40px;background:#f0f0f0;border-radius:6px;display:flex;align-items:center;justify-content:center;"><i class="fas fa-star" style="color:#1a3a6b;"></i></div>`;

            const btnSorteo = p.type === 'SORTEO'
                ? `<button class="btn-accion btn-ejecutar" onclick="adminPremiosPremium.verParticipantes(${p.id})" title="Ver participantes">
                       <i class="fas fa-users"></i>
                   </button>
                   ${p.drawExecuted
                       ? `<button class="btn-accion" style="background:#1a3a6b;color:white;" onclick="adminPremiosPremium.verResultados(${p.id}, '${p.name}')" title="Ver resultados">
                              <i class="fas fa-trophy"></i>
                          </button>`
                       : `<button class="btn-accion" style="background:#1a3a6b;color:white;" onclick="adminPremiosPremium.ejecutarSorteo(${p.id}, '${p.name}')" title="Ejecutar sorteo">
                              <i class="fas fa-random"></i>
                          </button>`
                   }`
                : '';

            return `
                <tr>
                    <td>${imagen}</td>
                    <td><strong>${p.name}</strong></td>
                    <td>${tipo}</td>
                    <td>${fechaSorteo}</td>
                    <td>${puntos}</td>
                    <td>${p.stock != null ? p.stock : '∞'}</td>
                    <td>${estado}</td>
                    <td style="white-space:nowrap;">
                        <div style="display:flex; flex-direction:row; align-items:center; gap:4px;">
                            ${btnSorteo}
                            <button class="btn-accion btn-imagen" onclick="adminPremiosPremium.abrirSubidaImagen(${p.id})" title="Cambiar imagen">
                                <i class="fas fa-image"></i>
                            </button>
                            <button class="btn-accion btn-editar" onclick="adminPremiosPremium.abrirFormulario(${p.id})" title="Editar">
                                <i class="fas fa-edit"></i>
                            </button>
                            <button class="btn-accion btn-eliminar" onclick="adminPremiosPremium.toggleActivo(${p.id}, ${p.active})" title="${p.active ? 'Desactivar' : 'Activar'}">
                                <i class="fas fa-${p.active ? 'eye-slash' : 'eye'}"></i>
                            </button>
                            <button class="btn-accion btn-eliminar" onclick="adminPremiosPremium.eliminarPremio(${p.id})" title="Eliminar" style="background:#fff0f0;color:#c0392b;border:1px solid #f5c6c6;">
                                <i class="fas fa-trash"></i>
                            </button>
                        </div>
                    </td>
                </tr>`;
        }).join('');

        this.renderPaginacion();
    },

    // ------------------------------------------
    // PAGINACIÓN
    // ------------------------------------------
    renderPaginacion() {
        let paginacion = document.getElementById('premiosPremiumPaginacion');
        if (!paginacion) {
            const seccion = document.getElementById('section-premiosPremium');
            if (!seccion) return;
            paginacion = document.createElement('div');
            paginacion.id = 'premiosPremiumPaginacion';
            paginacion.style.cssText = 'display:flex; justify-content:center; align-items:center; gap:1rem; padding:1rem 0;';
            seccion.appendChild(paginacion);
        }

        const totalPaginas = Math.ceil(this.datosActuales.length / this.porPagina);

        if (totalPaginas <= 1) {
            paginacion.style.display = 'none';
            return;
        }

        paginacion.style.display = 'flex';
        paginacion.innerHTML = `
            <button onclick="adminPremiosPremium.cambiarPagina(${this.paginaActual - 1})"
                ${this.paginaActual === 1 ? 'disabled' : ''}
                style="padding:0.4rem 0.9rem; border-radius:6px; border:1px solid #ddd; cursor:pointer; background:white;">
                <i class="fas fa-chevron-left"></i>
            </button>
            <span style="font-size:0.9rem; color:#666;">
                Página ${this.paginaActual} de ${totalPaginas}
            </span>
            <button onclick="adminPremiosPremium.cambiarPagina(${this.paginaActual + 1})"
                ${this.paginaActual >= totalPaginas ? 'disabled' : ''}
                style="padding:0.4rem 0.9rem; border-radius:6px; border:1px solid #ddd; cursor:pointer; background:white;">
                <i class="fas fa-chevron-right"></i>
            </button>
        `;
    },

    cambiarPagina(pagina) {
        const totalPaginas = Math.ceil(this.datosActuales.length / this.porPagina);
        if (pagina < 1 || pagina > totalPaginas) return;
        this.paginaActual = pagina;
        this.renderTabla();
        document.getElementById('section-premiosPremium')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },

    // ------------------------------------------
    // STATS
    // ------------------------------------------
    actualizarStats() {
        const total      = this.premios.length;
        const activos    = this.premios.filter(p => p.active).length;
        const sorteos    = this.premios.filter(p => p.type === 'SORTEO').length;
        const canjeables = this.premios.filter(p => p.type === 'CANJEABLE').length;
        document.getElementById('statPPTotal')?.setAttribute('data-value', total);
        document.getElementById('statPPTotal')      && (document.getElementById('statPPTotal').textContent      = total);
        document.getElementById('statPPActivos')    && (document.getElementById('statPPActivos').textContent    = activos);
        document.getElementById('statPPSorteos')    && (document.getElementById('statPPSorteos').textContent    = sorteos);
        document.getElementById('statPPCanjeables') && (document.getElementById('statPPCanjeables').textContent = canjeables);
    },

    // ------------------------------------------
    // ABRIR FORMULARIO
    // ------------------------------------------
    abrirFormulario(id = null) {
        this.editandoId      = id;
        this.imagenPendiente = null;
        const modal  = document.getElementById('modalPremiumOverlay');
        const titulo = document.getElementById('modalPremiumTitulo');

        document.getElementById('formPremiumNombre').value      = '';
        document.getElementById('formPremiumDescripcion').value = '';
        document.getElementById('formPremiumTipo').value        = 'CANJEABLE';
        document.getElementById('formPremiumPuntos').value      = '0';
        document.getElementById('formPremiumStock').value       = '';
        document.getElementById('formPremiumFechaSorteo').value = '';
        document.getElementById('formPremiumDetallesPremio').value = '';
        document.getElementById('formPremiumActivo').value      = 'true';
        document.getElementById('premiumDescCount').textContent = '0';
        document.getElementById('formPremiumPartner').value  = '';
        document.getElementById('formPremiumWebsite').value  = '';
        document.getElementById('formPremiumTerminos').value = '';
        document.getElementById('formPremiumTipoCodigo').value          = '';
        document.getElementById('formPremiumCodigoPersonalizado').value = '';
        this.toggleCamposTipo('CANJEABLE');
        document.getElementById('formPremiumDescuentoTipo').value      = 'PERCENTAGE';
        document.getElementById('formPremiumDescuentoValor').value     = '';
        document.getElementById('formPremiumCanalDescuento').value     = '';
        document.getElementById('formPremiumCompraMinima').value       = '';
        document.getElementById('formPremiumProductosAplicables').value = '';
        document.getElementById('formPremiumAcumulable').value         = 'false';
        document.getElementById('formPremiumExperienciaTipo').value    = '';
        document.getElementById('formPremiumEventoCupo').value         = '';
        document.getElementById('formPremiumEventoUbicacion').value    = '';
        document.getElementById('formPremiumDuracion').value           = '';
        document.getElementById('formPremiumIncluyeTraslado').value    = 'false';
        document.getElementById('formPremiumAptoAcompanante').value    = 'false';
        document.querySelectorAll('input[name="requisitoPremium"]').forEach(cb => cb.checked = false);
        document.getElementById('formPremiumMarca').value      = '';
        document.getElementById('formPremiumMaterial').value   = '';
        document.getElementById('formPremiumColor').value      = '';
        document.getElementById('formPremiumTalle').value      = '';
        document.getElementById('formPremiumDimensiones').value = '';
        document.getElementById('formPremiumPeso').value       = '';
        document.getElementById('formPremiumOrigen').value     = '';
        document.getElementById('formPremiumUnidades').value   = '';
        document.getElementById('formPremiumCondicion').value  = '';
        document.getElementById('formPremiumCadenaCine').value         = '';
        document.getElementById('formPremiumFormatoCine').value        = '';
        document.getElementById('formPremiumCantidadEntradas').value   = '';
        document.getElementById('formPremiumIncluyeConsumicion').value = '';
        document.getElementById('formPremiumRestriccionesCine').value  = '';

        if (id) {
                titulo.textContent = 'Editar Premio Premium';
                const p = this.premios.find(x => x.id === id);
                if (p) {
                    document.getElementById('formPremiumNombre').value      = p.name || '';
                    document.getElementById('formPremiumDescripcion').value = p.description || '';
                    document.getElementById('premiumDescCount').textContent = (p.description || '').length;
                    document.getElementById('formPremiumTipo').value        = p.type || 'CANJEABLE';
                    document.getElementById('formPremiumPuntos').value      = p.pointsRequired || 0;
                    document.getElementById('formPremiumStock').value       = p.stock != null ? p.stock : '';
                    document.getElementById('formPremiumPartner').value  = p.partner || '';
                    document.getElementById('formPremiumWebsite').value  = p.website || '';
                    document.getElementById('formPremiumTerminos').value = p.termsConditions || '';
                    document.getElementById('formPremiumActivo').value      = p.active ? 'true' : 'false';
                    document.getElementById('formPremiumTipoCodigo').value          = p.codeMode || 'RANDOM';
                    document.getElementById('formPremiumCodigoPersonalizado').value = p.customCode || '';
                    if (p.drawDate) {
                        document.getElementById('formPremiumFechaSorteo').value = p.drawDate.substring(0, 16);
                    }
                    document.getElementById('formPremiumDetallesPremio').value = p.prizeDetails || '';
                    document.getElementById('galeriaImagenesPremiumNuevo').style.display = 'none';
                    adminUI.cargarGaleriaImagenes(id, 'PREMIUM');
                    this.toggleCamposTipo(p.type);
                    if (p.type === 'CANJEABLE') {
                        document.getElementById('formPremiumMarca').value       = p.brand || '';
                        document.getElementById('formPremiumMaterial').value    = p.material || '';
                        document.getElementById('formPremiumColor').value       = p.color || '';
                        document.getElementById('formPremiumTalle').value       = p.size || '';
                        document.getElementById('formPremiumDimensiones').value = p.dimensions || '';
                        document.getElementById('formPremiumPeso').value        = p.weight || '';
                        document.getElementById('formPremiumOrigen').value      = p.origin || '';
                        document.getElementById('formPremiumUnidades').value    = p.unitsIncluded || '';
                        document.getElementById('formPremiumCondicion').value   = p.condition || '';
                    }
                    if (p.type === 'TICKET') {
                        document.getElementById('formPremiumCadenaCine').value         = p.cinemaChain || '';
                        document.getElementById('formPremiumFormatoCine').value        = p.cinemaFormat || '';
                        document.getElementById('formPremiumCantidadEntradas').value   = p.ticketsIncluded || '';
                        document.getElementById('formPremiumIncluyeConsumicion').value = p.includesSnack != null ? String(p.includesSnack) : '';
                        document.getElementById('formPremiumRestriccionesCine').value  = p.cinemaRestrictions || '';
                    }
                    if (p.type === 'DESCUENTO') {
                        document.getElementById('formPremiumDescuentoTipo').value       = p.discountType || 'PERCENTAGE';
                        document.getElementById('formPremiumDescuentoValor').value      = p.discountValue || '';
                        document.getElementById('formPremiumCanalDescuento').value      = p.discountChannel || '';
                        document.getElementById('formPremiumCompraMinima').value        = p.minimumPurchase || '';
                        document.getElementById('formPremiumProductosAplicables').value = p.applicableProducts || '';
                        document.getElementById('formPremiumAcumulable').value          = p.stackable != null ? String(p.stackable) : 'false';
                    }
                    if (p.type === 'EXPERIENCIA') {
                        document.getElementById('formPremiumExperienciaTipo').value    = p.experienceType || '';
                        document.getElementById('formPremiumEventoFecha').value        = p.eventDate ? p.eventDate.substring(0,16) : '';
                        document.getElementById('formPremiumEventoCupo').value         = p.maxCapacity || '';
                        document.getElementById('formPremiumEventoUbicacion').value    = p.location || '';
                        document.getElementById('formPremiumDuracion').value           = p.duration || '';
                        document.getElementById('formPremiumIncluyeTraslado').value    = p.includesTransport != null ? String(p.includesTransport) : 'false';
                        document.getElementById('formPremiumAptoAcompanante').value    = p.companionAllowed != null ? String(p.companionAllowed) : 'false';
                        if (p.requirements) {
                            const reqs = p.requirements.split(',').map(r => r.trim());
                            document.querySelectorAll('input[name="requisitoPremium"]').forEach(cb => {
                                cb.checked = reqs.includes(cb.value);
                            });
                        }
                    }
                }
            } else {
                titulo.textContent = 'Nuevo Premio Premium';
                document.getElementById('galeriaImagenesPremiumNuevo').style.display = 'block';
                document.getElementById('galeriaImagenesPremiumGrid').innerHTML = '';
            }

            modal.style.display = 'flex';
        },

    cerrarFormulario() {
        document.getElementById('modalPremiumOverlay').style.display = 'none';
        document.getElementById('galeriaImagenesPremiumGrid').innerHTML = '';
        document.getElementById('galeriaImagenesPremiumNuevo').style.display = 'none';
        this.editandoId      = null;
        this.imagenPendiente = null;
    },

    toggleCamposTipo(tipo) {
        const campoPuntos        = document.getElementById('campoPremiumPuntos');
        const campoSorteo        = document.getElementById('campoPremiumFechaSorteo');
        const campoStock         = document.getElementById('campoPremiumStock');
        const campoDescuento     = document.getElementById('campoPremiumDescuento');
        const campoExperiencia   = document.getElementById('campoPremiumExperiencia');
        const campoMerchandising = document.getElementById('campoPremiumMerchandising');
        const campoTicket        = document.getElementById('campoPremiumTicket');

        if (campoPuntos)        campoPuntos.style.display        = tipo !== 'SORTEO'      ? 'block' : 'none';
        if (campoSorteo)        campoSorteo.style.display        = tipo === 'SORTEO'      ? 'block' : 'none';
        const campoDetallesPremio = document.getElementById('campoPremiumDetallesPremio');
        if (campoDetallesPremio) campoDetallesPremio.style.display = tipo === 'SORTEO' ? 'block' : 'none';
        if (campoStock)         campoStock.style.display         = tipo !== 'SORTEO'      ? 'block' : 'none';
        if (campoDescuento)     campoDescuento.style.display     = tipo === 'DESCUENTO'   ? 'block' : 'none';
        if (campoExperiencia)   campoExperiencia.style.display   = tipo === 'EXPERIENCIA' ? 'block' : 'none';
        if (campoMerchandising) campoMerchandising.style.display = tipo === 'CANJEABLE'   ? 'block' : 'none';
        if (campoTicket)        campoTicket.style.display        = tipo === 'TICKET'      ? 'block' : 'none';

        // Código de canje: no aplica a sorteos
        const campoTipoCodigo = document.getElementById('campoPremiumTipoCodigo');
        if (campoTipoCodigo) campoTipoCodigo.style.display = tipo !== 'SORTEO' ? 'block' : 'none';
        this.toggleCodigoPersonalizado(document.getElementById('formPremiumTipoCodigo')?.value || '', tipo);
    },

    toggleCodigoPersonalizado(modo, tipo = document.getElementById('formPremiumTipo')?.value) {
        const campo = document.getElementById('campoPremiumCodigoPersonalizado');
        if (campo) campo.style.display = tipo !== 'SORTEO' && modo === 'PERSONALIZADO' ? 'block' : 'none';
    },

    // ------------------------------------------
    // PREVIEW DE IMAGEN
    // ------------------------------------------
    previewImagen(input) {
        const file = input.files[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
            alert('La imagen supera los 5MB');
            input.value = '';
            return;
        }
        this.imagenPendiente = file;
        const reader = new FileReader();
        reader.onload = (e) => {
            document.getElementById('premiumImagePreview').src            = e.target.result;
            document.getElementById('premiumImagePreview').style.display  = 'block';
            document.getElementById('premiumImagePlaceholder').style.display = 'none';
        };
        reader.readAsDataURL(file);
    },

    // ------------------------------------------
    // SUBIR IMAGEN A CLOUDINARY
    // ------------------------------------------
    async subirImagen(premioId, file) {
        const formData = new FormData();
        formData.append('image', file);
        const response = await fetch(`${CONFIG.API_URL}/admin/premium/rewards/${premioId}/image`, {
            method: 'POST',
            headers: { 'Authorization': `Bearer ${token}` },
            body: formData
        });
        if (!response.ok) throw new Error('Error al subir imagen');
        return await response.json();
    },

    // ------------------------------------------
    // SUBIDA RÁPIDA DESDE TABLA
    // ------------------------------------------
    abrirSubidaImagen(premioId) {
        const input = document.createElement('input');
        input.type   = 'file';
        input.accept = 'image/*';
        input.onchange = async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            if (file.size > 5 * 1024 * 1024) {
                alert('La imagen supera los 5MB');
                return;
            }
            try {
                await this.subirImagen(premioId, file);
                await this.cargarPremios();
            } catch {
                alert('Error al subir la imagen');
            }
        };
        input.click();
    },

    // ------------------------------------------
    // GUARDAR
    // ------------------------------------------
    async guardar() {
        const nombre = document.getElementById('formPremiumNombre').value.trim();
        if (!nombre) { alert('El nombre es obligatorio'); return; }

        const tipo        = document.getElementById('formPremiumTipo').value;
        const fechaSorteo = document.getElementById('formPremiumFechaSorteo').value;

        const tipoCodigo          = document.getElementById('formPremiumTipoCodigo').value;
        const codigoPersonalizado = document.getElementById('formPremiumCodigoPersonalizado').value.trim();
        if (tipo !== 'SORTEO') {
            if (!tipoCodigo) { alert('Elegí el tipo de código de canje'); return; }
            if (tipoCodigo === 'PERSONALIZADO' && !codigoPersonalizado) { alert('Escribí el código personalizado'); return; }
        }

        const body = {
            name:            nombre,
            description:     document.getElementById('formPremiumDescripcion').value.trim(),
            type:            tipo,
            pointsRequired:  tipo !== 'SORTEO' ? parseInt(document.getElementById('formPremiumPuntos').value) || 0 : 0,
            stock:           document.getElementById('formPremiumStock').value ? parseInt(document.getElementById('formPremiumStock').value) : null,
            partner:         document.getElementById('formPremiumPartner').value.trim() || null,
            website:         document.getElementById('formPremiumWebsite').value.trim() || null,
            termsConditions: document.getElementById('formPremiumTerminos').value.trim() || null,
            drawDate:        tipo === 'SORTEO' && fechaSorteo ? fechaSorteo : null,
                        prizeDetails:    tipo === 'SORTEO' ? document.getElementById('formPremiumDetallesPremio').value.trim() || null : null,
            active:          document.getElementById('formPremiumActivo').value === 'true',
            discountValue:        tipo === 'DESCUENTO' ? parseFloat(document.getElementById('formPremiumDescuentoValor').value) || null : null,
            discountType:         tipo === 'DESCUENTO' ? document.getElementById('formPremiumDescuentoTipo').value : null,
            discountChannel:      tipo === 'DESCUENTO' ? document.getElementById('formPremiumCanalDescuento').value || null : null,
            minimumPurchase:      tipo === 'DESCUENTO' ? parseFloat(document.getElementById('formPremiumCompraMinima').value) || null : null,
            applicableProducts:   tipo === 'DESCUENTO' ? document.getElementById('formPremiumProductosAplicables').value.trim() || null : null,
            stackable:            tipo === 'DESCUENTO' ? document.getElementById('formPremiumAcumulable').value === 'true' : null,
            experienceType:       tipo === 'EXPERIENCIA' ? document.getElementById('formPremiumExperienciaTipo').value.trim() || null : null,
            location:             tipo === 'EXPERIENCIA' ? document.getElementById('formPremiumEventoUbicacion').value.trim() || null : null,
            eventDate:            tipo === 'EXPERIENCIA' ? document.getElementById('formPremiumEventoFecha').value || null : null,
            maxCapacity:          tipo === 'EXPERIENCIA' ? parseInt(document.getElementById('formPremiumEventoCupo').value) || null : null,
            duration:             tipo === 'EXPERIENCIA' ? document.getElementById('formPremiumDuracion').value.trim() || null : null,
            includesTransport:    tipo === 'EXPERIENCIA' ? document.getElementById('formPremiumIncluyeTraslado').value === 'true' : null,
            requirements:         tipo === 'EXPERIENCIA' ? Array.from(document.querySelectorAll('input[name="requisitoPremium"]:checked')).map(cb => cb.value).join(', ') || null : null,
            companionAllowed:     tipo === 'EXPERIENCIA' ? document.getElementById('formPremiumAptoAcompanante').value === 'true' : null,
            brand:                tipo === 'CANJEABLE' ? document.getElementById('formPremiumMarca').value.trim() || null : null,
            material:             tipo === 'CANJEABLE' ? document.getElementById('formPremiumMaterial').value.trim() || null : null,
            color:                tipo === 'CANJEABLE' ? document.getElementById('formPremiumColor').value.trim() || null : null,
            size:                 tipo === 'CANJEABLE' ? document.getElementById('formPremiumTalle').value.trim() || null : null,
            dimensions:           tipo === 'CANJEABLE' ? document.getElementById('formPremiumDimensiones').value.trim() || null : null,
            weight:               tipo === 'CANJEABLE' ? document.getElementById('formPremiumPeso').value.trim() || null : null,
            origin:               tipo === 'CANJEABLE' ? document.getElementById('formPremiumOrigen').value.trim() || null : null,
            unitsIncluded:        tipo === 'CANJEABLE' ? document.getElementById('formPremiumUnidades').value.trim() || null : null,
            condition:            tipo === 'CANJEABLE' ? document.getElementById('formPremiumCondicion').value || null : null,
            cinemaChain:          tipo === 'TICKET' ? document.getElementById('formPremiumCadenaCine').value.trim() || null : null,
            cinemaFormat:         tipo === 'TICKET' ? document.getElementById('formPremiumFormatoCine').value || null : null,
            cinemaRestrictions:   tipo === 'TICKET' ? document.getElementById('formPremiumRestriccionesCine').value.trim() || null : null,
            ticketsIncluded:      tipo === 'TICKET' ? parseInt(document.getElementById('formPremiumCantidadEntradas').value) || null : null,
            includesSnack:        tipo === 'TICKET' ? (document.getElementById('formPremiumIncluyeConsumicion').value !== '' ? document.getElementById('formPremiumIncluyeConsumicion').value === 'true' : null) : null,
            codeMode:             tipo !== 'SORTEO' ? tipoCodigo : 'RANDOM',
            customCode:           tipo !== 'SORTEO' && tipoCodigo === 'PERSONALIZADO' ? codigoPersonalizado : null,
        };

        const url    = this.editandoId ? `${CONFIG.API_URL}/admin/premium/rewards/${this.editandoId}` : `${CONFIG.API_URL}/admin/premium/rewards`;
        const method = this.editandoId ? 'PUT' : 'POST';

        try {
            const response = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify(body)
            });
            if (!response.ok) throw new Error(`Error ${response.status}`);
            const saved = await response.json();

            document.getElementById('galeriaImagenesPremiumNuevo').style.display = 'none';
            await adminUI.cargarGaleriaImagenes(saved.id, 'PREMIUM');

            this.cerrarFormulario();
            await this.cargarPremios();
        } catch (error) {
            alert('Error al guardar el premio premium');
        }
    },

    // ------------------------------------------
    // TOGGLE ACTIVO
    // ------------------------------------------
    async toggleActivo(id, activo) {
        const accion = activo ? 'desactivar' : 'activar';
        if (!confirm(`¿Querés ${accion} este premio?`)) return;
        try {
            const response = await fetch(`${CONFIG.API_URL}/admin/premium/rewards/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ active: !activo })
            });
            if (!response.ok) throw new Error();
            await this.cargarPremios();
        } catch {
            alert('Error al actualizar el premio');
        }
    },

    // ------------------------------------------
        // ELIMINAR (borrado lógico)
        // ------------------------------------------
        async eliminarPremio(id) {
            if (!confirm('¿Confirmás eliminar este premio? No aparecerá más en la plataforma.')) return;
            try {
                const response = await fetch(`${CONFIG.API_URL}/admin/premium/rewards/${id}/delete`, {
                    method: 'DELETE',
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!response.ok) throw new Error();
                await this.cargarPremios();
            } catch {
                alert('Error al eliminar el premio');
            }
        },

    // ------------------------------------------
    // VER PARTICIPANTES DEL SORTEO
    // ------------------------------------------
    async verParticipantes(id) {
        try {
            const response = await fetch(`${CONFIG.API_URL}/admin/premium/rewards/${id}/entries`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) throw new Error();
            const data = await response.json();

            const lista  = document.getElementById('participantesLista');
            const titulo = document.getElementById('modalParticipantesTitulo');
            const premio = this.premios.find(p => p.id === id);
            titulo.textContent = `Participantes — ${premio?.name || 'Sorteo'}`;

            if (data.entries.length === 0) {
                lista.innerHTML = '<p style="color:#888;text-align:center;padding:1rem;">Nadie se anotó aún</p>';
            } else {
                lista.innerHTML = `
                    <p style="margin-bottom:1rem;color:#555;"><strong>${data.totalEntries}</strong> participantes anotados</p>
                    <table class="admin-table">
                        <thead><tr><th>Usuario</th><th>Email</th><th>Fecha</th></tr></thead>
                        <tbody>
                            ${data.entries.map(e => `
                                <tr>
                                    <td>${e.userName}</td>
                                    <td>${e.userEmail}</td>
                                    <td>${new Date(e.enteredAt).toLocaleDateString('es-AR')}</td>
                                </tr>`).join('')}
                        </tbody>
                    </table>`;
            }

            document.getElementById('modalParticipantesOverlay').style.display = 'flex';
        } catch {
            alert('Error al cargar los participantes');
        }
    },

    cerrarParticipantes() {
        document.getElementById('modalParticipantesOverlay').style.display = 'none';
    },

    // ------------------------------------------
    // EJECUTAR SORTEO
    // ------------------------------------------
    async verResultados(id, nombre) {
            try {
                const response = await fetch(`${CONFIG.API_URL}/admin/premium/rewards/${id}/draw/results`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!response.ok) throw new Error();
                const results = await response.json();
                adminPremiosPremium._mostrarResultadosSorteo(results, id);
            } catch {
                alert('Error al cargar los resultados del sorteo');
            }
        },

        async ejecutarSorteo(id, nombre) {
            if (!confirm(`¿Ejecutar el sorteo de "${nombre}"? Esta acción no se puede deshacer.`)) return;
            try {
                const response = await fetch(`${CONFIG.API_URL}/admin/premium/rewards/${id}/draw`, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (!response.ok) throw new Error();
                const result = await response.json();
                adminPremiosPremium._mostrarResultadosSorteo(result, id);
                await this.cargarPremios();
            } catch {
                alert('Error al ejecutar el sorteo');
            }
        },

        _mostrarResultadosSorteo(result, rewardId) {
            // Construir filas de seleccionados
            const seleccionados = [
                { pos: 1, label: '🏆 Ganador/a',   id: result.winnerId,    name: result.winnerName,    email: result.winnerEmail },
                { pos: 2, label: '🥈 Suplente 1',  id: result.suplente1Id, name: result.suplente1Name, email: '' },
                { pos: 3, label: '🥉 Suplente 2',  id: result.suplente2Id, name: result.suplente2Name, email: '' },
            ].filter(s => s.id);

            const filas = seleccionados.map(s => `
                <tr id="fila-resultado-${s.pos}">
                    <td style="padding:0.75rem; font-weight:600;">${s.label}</td>
                    <td style="padding:0.75rem;">${s.name || '—'}</td>
                    <td style="padding:0.75rem; color:#888; font-size:0.85rem;">${s.email || '—'}</td>
                    <td style="padding:0.75rem;">
                        ${s.pos === 1 ? `
                            <button onclick="adminPremiosPremium._descalificarGanador(${rewardId}, ${s.pos})"
                                style="background:#e50914;color:white;border:none;border-radius:6px;padding:0.4rem 0.8rem;cursor:pointer;font-size:0.82rem;">
                                Descalificar
                            </button>` : '—'}
                    </td>
                </tr>`).join('');

            // Crear modal
            let modal = document.getElementById('modalResultadosSorteo');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'modalResultadosSorteo';
                modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.6);z-index:99999;display:flex;align-items:center;justify-content:center;padding:1rem;';
                document.body.appendChild(modal);
            }

            modal.innerHTML = `
                <div style="background:white;border-radius:16px;width:100%;max-width:600px;overflow:hidden;">
                    <div style="background:#1a3a6b;padding:1.25rem 1.5rem;display:flex;align-items:center;justify-content:space-between;">
                        <h3 style="color:white;margin:0;font-size:1rem;">🏆 Resultado del sorteo</h3>
                        <button onclick="document.getElementById('modalResultadosSorteo').remove()"
                            style="background:rgba(255,255,255,0.2);border:none;color:white;width:28px;height:28px;border-radius:50%;cursor:pointer;">✕</button>
                    </div>
                    <div style="padding:1.5rem;">
                        <p style="margin:0 0 1rem;font-size:0.88rem;color:#555;">
                            Total participantes: <strong>${result.totalParticipants}</strong> —
                            Elegibles premium: <strong>${result.elegibles || '—'}</strong>
                        </p>
                        <table style="width:100%;border-collapse:collapse;font-size:0.88rem;">
                            <thead>
                                <tr style="background:#f5f5f5;">
                                    <th style="padding:0.75rem;text-align:left;">Posición</th>
                                    <th style="padding:0.75rem;text-align:left;">Usuario</th>
                                    <th style="padding:0.75rem;text-align:left;">Email</th>
                                    <th style="padding:0.75rem;text-align:left;">Acción</th>
                                </tr>
                            </thead>
                            <tbody id="tbodyResultados">${filas}</tbody>
                        </table>
                    </div>
                    <div style="padding:1rem 1.5rem;border-top:1px solid #f0f0f0;text-align:right;">
                        <button onclick="document.getElementById('modalResultadosSorteo').remove()"
                            style="padding:0.6rem 1.25rem;border:1px solid #ddd;background:none;border-radius:8px;color:#666;cursor:pointer;">
                            Cerrar
                        </button>
                    </div>
                </div>`;

            modal.style.display = 'flex';
        },

        async _descalificarGanador(rewardId, position) {
            if (!confirm('¿Descalificar a este seleccionado? El siguiente suplente pasará a ser ganador.')) return;
            try {
                const response = await fetch(
                    `${CONFIG.API_URL}/admin/premium/rewards/${rewardId}/draw/descalificar/${position}`,
                    { method: 'POST', headers: { 'Authorization': `Bearer ${token}` } }
                );
                if (!response.ok) throw new Error();
                const result = await response.json();
                alert(`✅ Descalificación aplicada.\nNuevo ganador: ${result.nuevoGanadorName}`);
                document.getElementById('modalResultadosSorteo')?.remove();
                await this.cargarPremios();
            } catch {
                alert('Error al descalificar');
            }
        }
    };