// ==========================================
// 1. CONFIGURACIÓN DE FIREBASE
// ==========================================
const firebaseConfig = {
    apiKey: "AIzaSyCiXZOBRVurPwOFAOA6RNJaq-JQME6S-3o",
    authDomain: "gestion-de-reservas-64793.firebaseapp.com",
    projectId: "gestion-de-reservas-64793",
    storageBucket: "gestion-de-reservas-64793.firebasestorage.app",
    messagingSenderId: "651272756454",
    appId: "1:651272756454:web:a2622956cd731a8ef0ef27",
    measurementId: "G-Q5LE83PNFH"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

// ==========================================
// 2. CONFIGURACIÓN DE CABAÑAS Y VARIABLES
// ==========================================
const ALL_CABINS = [
    "Cabaña A",
    "Cabaña B",
    "Cabaña C",
    "Cabaña D",
    "Cabaña E",
    "Cabaña F"
];

// Mapeo automático para mantener compatibilidad con reservas antiguas (1-6 -> A-F)
const LEGACY_CABIN_MAP = {
    "Cabaña 1": "Cabaña A",
    "Cabaña 2": "Cabaña B",
    "Cabaña 3": "Cabaña C",
    "Cabaña 4": "Cabaña D",
    "Cabaña 5": "Cabaña E",
    "Cabaña 6": "Cabaña F"
};

function normalizeCabinName(cabin) {
    return LEGACY_CABIN_MAP[cabin] || cabin;
}

function getCabinLetter(cabinName) {
    return cabinName ? cabinName.replace("Cabaña ", "").trim() : "";
}

let currentDate = new Date();
let bookings = [];
let editingBookingId = null;

const monthYear = document.getElementById('monthYear');
const daysContainer = document.getElementById('daysContainer');
const cabinFilter = document.getElementById('cabinFilter');

const Toast = Swal.mixin({
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: 2800,
    timerProgressBar: true
});

// ==========================================
// 3. TEMA CLARO / OSCURO
// ==========================================
function initTheme() {
    const savedTheme = localStorage.getItem('cabinsTheme');
    if (savedTheme === 'dark') {
        document.body.classList.add('dark-mode');
    }
    updateThemeIcon();
}

function toggleTheme() {
    document.body.classList.toggle('dark-mode');
    const isDark = document.body.classList.contains('dark-mode');
    localStorage.setItem('cabinsTheme', isDark ? 'dark' : 'light');
    updateThemeIcon();
}

function updateThemeIcon() {
    const btn = document.getElementById('btnTheme');
    if (!btn) return;
    const isDark = document.body.classList.contains('dark-mode');
    btn.innerHTML = isDark ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
    btn.title = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
}

// ==========================================
// 4. SISTEMA DE LOGIN (SEGURIDAD)
// ==========================================
auth.onAuthStateChanged((user) => {
    if (user) {
        console.log("Usuario conectado:", user.email);
        iniciarApp();
        mostrarBotonLogout();
    } else {
        console.log("Nadie conectado");
        bookings = [];
        renderCalendar();
        pedirLogin();
    }
});

function pedirLogin() {
    Swal.fire({
        title: 'Acceso Familiar',
        html: `
            <input type="email" id="loginEmail" class="swal2-input" placeholder="Correo">
            <input type="password" id="loginPass" class="swal2-input" placeholder="Contraseña">
            <div style="display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 15px;">
                <input type="checkbox" id="showPass" style="width: 18px; height: 18px; cursor: pointer;">
                <label for="showPass" style="cursor: pointer; font-size: 0.9rem;">Mostrar contraseña</label>
            </div>
        `,
        confirmButtonText: 'Entrar',
        confirmButtonColor: '#4e54c8',
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => {
            const loginPass = Swal.getPopup().querySelector('#loginPass');
            const showPass = Swal.getPopup().querySelector('#showPass');
            showPass.addEventListener('change', () => {
                loginPass.type = showPass.checked ? 'text' : 'password';
            });
        },
        preConfirm: () => {
            const email = Swal.getPopup().querySelector('#loginEmail').value.trim();
            const password = Swal.getPopup().querySelector('#loginPass').value;
            if (!email || !password) {
                Swal.showValidationMessage('Por favor ingresa usuario y contraseña');
                return false;
            }
            return { email, password };
        }
    }).then((result) => {
        if (!result.value) return;
        auth.signInWithEmailAndPassword(result.value.email, result.value.password)
            .then(() => {
                Toast.fire({ icon: 'success', title: '¡Bienvenido!' });
            })
            .catch(() => {
                Swal.fire({ icon: 'error', title: 'Error', text: 'Correo o contraseña incorrectos' })
                    .then(() => pedirLogin());
            });
    });
}

function cerrarSesion() {
    auth.signOut().then(() => {
        location.reload();
    });
}

function mostrarBotonLogout() {
    const headerActions = document.querySelector('.header-actions');
    if (document.getElementById('btnLogout')) return;

    const btn = document.createElement('button');
    btn.id = 'btnLogout';
    btn.className = 'btn-outline btn-logout';
    btn.innerHTML = '<i class="fas fa-sign-out-alt"></i>';
    btn.title = "Cerrar Sesión";
    btn.onclick = cerrarSesion;

    headerActions.appendChild(btn);
}

// ==========================================
// 5. LÓGICA DE DATOS (FIRESTORE)
// ==========================================
function iniciarApp() {
    db.collection("reservas").onSnapshot((snapshot) => {
        bookings = [];
        snapshot.forEach((doc) => {
            const data = doc.data();
            bookings.push({
                id: doc.id,
                ...data,
                cabin: normalizeCabinName(data.cabin)
            });
        });
        renderCalendar();
        updateGuestHistory();
        renderDailyAlerts();
    }, (error) => {
        console.error("Error al leer datos:", error);
    });

    db.collection("config").doc("notas_generales").onSnapshot((doc) => {
        if (doc.exists) {
            const notesArea = document.getElementById('notesArea');
            if (document.activeElement !== notesArea) {
                notesArea.value = doc.data().contenido || "";
            }
        }
    });
}

// ==========================================
// 6. HELPERS DE FECHA (SIN BUG DE ZONA HORARIA)
// ==========================================
function parseLocalDate(dateStr) {
    if (!dateStr) return null;
    const [year, month, day] = dateStr.split('-').map(Number);
    return new Date(year, month - 1, day);
}

function formatDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getLocalToday() {
    return formatDate(new Date());
}

function formatShortDate(dateStr) {
    if (!dateStr) return "";
    const [, month, day] = dateStr.split('-');
    return `${day}/${month}`;
}

function calculateNights(start, end) {
    const d1 = parseLocalDate(start);
    const d2 = parseLocalDate(end);
    if (!d1 || !d2) return 0;
    return Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
}

// ==========================================
// 7. CALENDARIO Y UI
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    renderCalendar();
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
});

function renderCalendar() {
    const filter = cabinFilter.value;
    currentDate.setDate(1);
    const month = currentDate.getMonth();
    const year = currentDate.getFullYear();
    const lastDay = new Date(year, month + 1, 0).getDate();
    const firstDayIndex = currentDate.getDay();

    const months = [
        "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
        "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
    ];
    monthYear.innerText = `${months[month]} ${year}`;

    let daysHTML = "";
    for (let i = 0; i < firstDayIndex; i++) {
        daysHTML += `<div class="day empty"></div>`;
    }

    const todayReal = getLocalToday();
    const cabinsToShow = (filter === 'all') ? ALL_CABINS : [filter];

    for (let i = 1; i <= lastDay; i++) {
        const dateObj = new Date(year, month, i);
        const dateStr = formatDate(dateObj);
        const isToday = dateStr === todayReal ? "today" : "";
        let slotsHTML = "";

        cabinsToShow.forEach((cabinName) => {
            const letter = getCabinLetter(cabinName);
            const endingBooking = bookings.find(b => b.cabin === cabinName && b.end === dateStr);
            const startingBooking = bookings.find(b => b.cabin === cabinName && b.start === dateStr);
            const ongoingBooking = bookings.find(b => b.cabin === cabinName && b.start < dateStr && b.end > dateStr);

            if (endingBooking && startingBooking) {
                slotsHTML += `
                <div class="booking-slot">
                    <div class="double-bar-container">
                        <div class="half-bar half-left bg-${endingBooking.status}" onclick="editBooking('${endingBooking.id}', event)" title="${cabinName} · Sale: ${endingBooking.guest}">
                            <span class="cabin-badge">${letter}</span>
                            <i class="fas fa-sign-out-alt"></i> ${endingBooking.guest.split(' ')[0]}
                        </div>
                        <div class="half-bar half-right bg-${startingBooking.status}" onclick="editBooking('${startingBooking.id}', event)" title="${cabinName} · Entra: ${startingBooking.guest}">
                            ${startingBooking.guest.split(' ')[0]} <i class="fas fa-sign-in-alt"></i>
                        </div>
                    </div>
                </div>`;
            } else {
                const booking = endingBooking || startingBooking || ongoingBooking;
                if (booking) {
                    let barClass = "bar-mid";
                    if (booking.start === booking.end) barClass = "bar-single";
                    else if (dateStr === booking.start) barClass = "bar-start";
                    else if (dateStr === booking.end) barClass = "bar-end";

                    let content = "&nbsp;";
                    if (dateStr === booking.start) {
                        content = `<span class="cabin-badge">${letter}</span><i class="fas fa-sign-in-alt"></i> ${booking.guest.split(' ')[0]}`;
                    } else if (dateStr === booking.end) {
                        content = `<i class="fas fa-sign-out-alt"></i>`;
                    } else if (i === 1) {
                        content = `<span class="cabin-badge">${letter}</span> ${booking.guest.split(' ')[0]}`;
                    }

                    slotsHTML += `
                    <div class="booking-slot" title="${booking.cabin}: ${booking.guest} (${formatShortDate(booking.start)} al ${formatShortDate(booking.end)})">
                        <div class="booking-bar ${barClass} bg-${booking.status}" onclick="editBooking('${booking.id}', event)">
                            ${content}
                        </div>
                    </div>`;
                } else {
                    slotsHTML += `<div class="booking-slot"><div class="booking-placeholder"></div></div>`;
                }
            }
        });

        daysHTML += `
        <div class="day ${isToday}" onclick="openModalWithDate('${dateStr}')">
            <div class="day-number"><span>${i}</span></div>
            ${slotsHTML}
        </div>`;
    }

    daysContainer.innerHTML = daysHTML;
    calculateMonthlyStats();

    const searchInput = document.getElementById('searchInput');
    if (searchInput && searchInput.value.trim().length > 0) {
        searchBooking();
    } else {
        renderBookingList();
    }

    const loader = document.getElementById('appLoader');
    if (loader) {
        loader.style.display = 'none';
    }
}

function changeMonth(direction) {
    currentDate.setMonth(currentDate.getMonth() + direction);
    renderCalendar();
}

function goToToday() {
    currentDate = new Date();
    renderCalendar();
}

// ==========================================
// 8. GUARDAR, EDITAR Y BORRAR RESERVAS
// ==========================================
function saveBooking() {
    if (!auth.currentUser) return Swal.fire('Error', 'Debes iniciar sesión', 'error');

    const guest = document.getElementById('guestName').value.trim();
    const phone = document.getElementById('guestPhone').value.trim();
    const cabin = document.getElementById('cabinName').value;
    const start = document.getElementById('checkIn').value;
    const end = document.getElementById('checkOut').value;
    const price = parseFloat(document.getElementById('pricePerNight').value) || 0;
    const status = document.getElementById('paymentStatus').value;

    if (!guest || !start || !end) {
        Swal.fire({ icon: 'warning', title: 'Faltan datos', text: 'Completa el nombre del huésped y las fechas.' });
        return;
    }
    if (start > end) {
        Swal.fire({ icon: 'error', title: 'Fechas inválidas', text: 'La fecha de salida debe ser posterior a la entrada.' });
        return;
    }

    const conflict = checkOverlap(cabin, start, end, editingBookingId);
    if (conflict) {
        Swal.fire({
            icon: 'error',
            title: '¡Superposición!',
            text: `${cabin} ya está ocupada por ${conflict.guest} (${formatShortDate(conflict.start)} al ${formatShortDate(conflict.end)}).`
        });
        return;
    }

    const nights = calculateNights(start, end);
    const total = nights * price;
    const bookingData = {
        guest,
        phone,
        cabin,
        start,
        end,
        pricePerNight: price,
        status,
        totalPrice: total
    };

    const btnSave = document.getElementById('btnSaveBooking');
    btnSave.disabled = true;

    const action = editingBookingId
        ? db.collection("reservas").doc(editingBookingId).update(bookingData)
        : db.collection("reservas").add(bookingData);

    action
        .then(() => {
            closeModal();
            Toast.fire({ icon: 'success', title: editingBookingId ? 'Reserva actualizada' : 'Reserva guardada' });
        })
        .catch((err) => {
            console.error(err);
            Swal.fire('Error', 'No se pudo guardar la reserva.', 'error');
        })
        .finally(() => {
            btnSave.disabled = false;
        });
}

function deleteFromModal() {
    if (!auth.currentUser || !editingBookingId) return;

    Swal.fire({
        title: '¿Eliminar reserva?',
        text: 'Esta acción no se puede deshacer.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#eb3b5a',
        cancelButtonText: 'Cancelar',
        confirmButtonText: 'Sí, borrar'
    }).then((result) => {
        if (result.isConfirmed) {
            db.collection("reservas").doc(editingBookingId).delete()
                .then(() => {
                    closeModal();
                    Toast.fire({ icon: 'success', title: 'Reserva eliminada' });
                });
        }
    });
}

// Guardar notas con debounce e indicador visual
let timeoutNotas;
document.getElementById('notesArea').addEventListener('input', (e) => {
    if (!auth.currentUser) return;
    const statusEl = document.getElementById('notesStatus');
    if (statusEl) statusEl.innerText = 'Guardando...';

    clearTimeout(timeoutNotas);
    timeoutNotas = setTimeout(() => {
        db.collection("config").doc("notas_generales").set({ contenido: e.target.value })
            .then(() => {
                if (statusEl) {
                    statusEl.innerText = 'Guardado ✓';
                    setTimeout(() => { statusEl.innerText = ''; }, 2000);
                }
            });
    }, 800);
});

// ==========================================
// 9. MODAL, VALIDACIONES Y UTILIDADES
// ==========================================
function checkOverlap(cabin, start, end, ignoreId = null) {
    const newStart = parseLocalDate(start);
    const newEnd = parseLocalDate(end);

    return bookings.find(b => {
        if (ignoreId && b.id === ignoreId) return false;
        if (b.cabin !== cabin) return false;
        const bStart = parseLocalDate(b.start);
        const bEnd = parseLocalDate(b.end);
        return newStart < bEnd && newEnd > bStart;
    });
}

function openModal() {
    if (!auth.currentUser) {
        pedirLogin();
        return;
    }
    editingBookingId = null;
    cleanForm();
    if (cabinFilter.value !== 'all') {
        document.getElementById('cabinName').value = cabinFilter.value;
    }
    document.getElementById('modalTitle').innerText = "Nueva Reserva";
    document.getElementById('btnDeleteModal').style.display = 'none';
    document.getElementById('bookingModal').style.display = 'flex';
}

function openModalWithDate(dateStr) {
    if (!auth.currentUser) {
        pedirLogin();
        return;
    }
    openModal();
    document.getElementById('checkIn').value = dateStr;

    const nextDay = parseLocalDate(dateStr);
    nextDay.setDate(nextDay.getDate() + 1);
    document.getElementById('checkOut').value = formatDate(nextDay);
    calculateTotalPreview();
}

function closeModal() {
    document.getElementById('bookingModal').style.display = 'none';
}

window.onclick = function (e) {
    if (e.target === document.getElementById('bookingModal')) closeModal();
};

function cleanForm() {
    document.getElementById('guestName').value = "";
    document.getElementById('guestPhone').value = "";
    document.getElementById('cabinName').value = ALL_CABINS[0];
    document.getElementById('checkIn').value = "";
    document.getElementById('checkOut').value = "";
    document.getElementById('pricePerNight').value = "";
    document.getElementById('paymentStatus').value = "pending";
    document.getElementById('totalPreview').innerText = "Total estimado: $0";
}

function editBooking(id, event) {
    if (event) event.stopPropagation();
    const booking = bookings.find(b => b.id === id);
    if (!booking) return;

    editingBookingId = id;
    document.getElementById('modalTitle').innerText = "Editar Reserva";
    document.getElementById('guestName').value = booking.guest || "";
    document.getElementById('guestPhone').value = booking.phone || "";
    document.getElementById('cabinName').value = normalizeCabinName(booking.cabin);
    document.getElementById('checkIn').value = booking.start;
    document.getElementById('checkOut').value = booking.end;
    document.getElementById('pricePerNight').value = booking.pricePerNight || "";
    document.getElementById('paymentStatus').value = booking.status || "pending";

    calculateTotalPreview();
    document.getElementById('btnDeleteModal').style.display = 'inline-flex';
    document.getElementById('bookingModal').style.display = 'flex';
}

function calculateMonthlyStats() {
    const month = currentDate.getMonth();
    const year = currentDate.getFullYear();
    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 0);

    const monthBookings = bookings.filter(b => {
        const bStart = parseLocalDate(b.start);
        const bEnd = parseLocalDate(b.end);
        return bStart <= monthEnd && bEnd >= monthStart;
    });

    const totalRevenue = monthBookings.reduce((acc, b) => acc + (parseFloat(b.totalPrice) || 0), 0);
    document.getElementById('monthRevenue').innerText = `$${totalRevenue.toLocaleString('es-AR')}`;
    document.getElementById('monthOccupancy').innerText = monthBookings.length;
}

function buildWhatsAppLink(phone, guest, cabin) {
    if (!phone) return null;
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone) return null;
    const msg = encodeURIComponent(`Hola ${guest.split(' ')[0]}, te escribimos por tu reserva en ${cabin}.`);
    return `https://wa.me/${cleanPhone}?text=${msg}`;
}

function renderBookingItemHTML(b) {
    const borderColor = b.status === 'paid'
        ? 'var(--success)'
        : (b.status === 'deposit' ? 'var(--warning)' : 'var(--pending-bg)');
    const nights = calculateNights(b.start, b.end);
    const waLink = buildWhatsAppLink(b.phone, b.guest, b.cabin);

    return `
    <div class="booking-list-item" style="border-left-color: ${borderColor}">
        <div class="booking-list-info">
            <div>
                <strong>${b.guest}</strong>
                <span class="booking-cabin-pill">${b.cabin}</span>
            </div>
            <div class="booking-meta">
                <span><i class="far fa-calendar-alt"></i> ${formatShortDate(b.start)} al ${formatShortDate(b.end)} (${nights} ${nights === 1 ? 'noche' : 'noches'})</span>
                <span><i class="fas fa-dollar-sign"></i> ${(parseFloat(b.totalPrice) || 0).toLocaleString('es-AR')}</span>
            </div>
        </div>
        <div class="booking-list-actions">
            ${waLink ? `<a class="icon-action-btn whatsapp" href="${waLink}" target="_blank" rel="noopener" title="Enviar WhatsApp"><i class="fab fa-whatsapp"></i></a>` : ''}
            <button class="icon-action-btn" onclick="editBooking('${b.id}')" title="Editar reserva">
                <i class="fas fa-pencil-alt"></i>
            </button>
        </div>
    </div>`;
}

function renderBookingList() {
    const listDiv = document.getElementById('bookingList');
    const countBadge = document.getElementById('listCountBadge');
    const month = currentDate.getMonth();
    const year = currentDate.getFullYear();

    const upcoming = bookings.filter(b => {
        const d = parseLocalDate(b.start);
        return d && d.getMonth() === month && d.getFullYear() === year;
    }).sort((a, b) => parseLocalDate(a.start) - parseLocalDate(b.start));

    if (countBadge) countBadge.innerText = upcoming.length;

    if (upcoming.length === 0) {
        listDiv.innerHTML = `<p style="color: var(--text-light); text-align:center; margin: 15px 0;">Sin reservas registradas para este mes.</p>`;
        return;
    }

    listDiv.innerHTML = upcoming.map(renderBookingItemHTML).join('');
}

function searchBooking() {
    const input = document.getElementById('searchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    const text = input.value.trim().toLowerCase();
    const listDiv = document.getElementById('bookingList');
    const countBadge = document.getElementById('listCountBadge');

    if (clearBtn) clearBtn.style.display = text.length > 0 ? 'flex' : 'none';

    if (text.length === 0) {
        renderBookingList();
        return;
    }

    const filtered = bookings
        .filter(b =>
            (b.guest || '').toLowerCase().includes(text) ||
            (b.cabin || '').toLowerCase().includes(text) ||
            (b.phone || '').toLowerCase().includes(text)
        )
        .sort((a, b) => parseLocalDate(b.start) - parseLocalDate(a.start));

    if (countBadge) countBadge.innerText = filtered.length;

    listDiv.innerHTML = filtered.length > 0
        ? filtered.map(renderBookingItemHTML).join('')
        : `<p style="color: var(--text-light); text-align:center; margin: 15px 0;">No se encontraron resultados para "${input.value}".</p>`;
}

function clearSearch() {
    const input = document.getElementById('searchInput');
    input.value = '';
    searchBooking();
    input.focus();
}

function updateGuestHistory() {
    const dataList = document.getElementById('guestHistory');
    dataList.innerHTML = '';
    const guests = [...new Set(bookings.map(b => b.guest).filter(Boolean))];
    guests.forEach(name => {
        const option = document.createElement('option');
        option.value = name;
        dataList.appendChild(option);
    });
}

function exportToPDF() {
    const { jsPDF } = window.jspdf;
    const month = currentDate.getMonth();
    const year = currentDate.getFullYear();
    const monthName = document.getElementById('monthYear').innerText;
    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 0);

    const monthlyBookings = bookings
        .filter(b => {
            const start = parseLocalDate(b.start);
            const end = parseLocalDate(b.end);
            return start <= monthEnd && end >= monthStart;
        })
        .sort((a, b) => parseLocalDate(a.start) - parseLocalDate(b.start));

    if (monthlyBookings.length === 0) {
        Swal.fire({ icon: 'info', title: 'Sin datos', text: 'No hay reservas en este mes para exportar.' });
        return;
    }

    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text("Reporte de Reservas - Mis Cabañas", 14, 20);
    doc.setFontSize(11);
    doc.setTextColor(100);
    doc.text(`Período: ${monthName}  |  Total de reservas: ${monthlyBookings.length}`, 14, 28);

    const tableColumn = ["Cabaña", "Huésped", "Entrada", "Salida", "Noches", "Total", "Estado"];
    let totalMoney = 0;

    const tableRows = monthlyBookings.map(b => {
        const price = parseFloat(b.totalPrice) || 0;
        totalMoney += price;
        const statusEsp = b.status === 'paid' ? "Pagado" : (b.status === 'deposit' ? "Señado" : "Pendiente");
        return [
            b.cabin,
            b.guest,
            formatShortDate(b.start),
            formatShortDate(b.end),
            calculateNights(b.start, b.end),
            `$${price.toLocaleString('es-AR')}`,
            statusEsp
        ];
    });

    doc.autoTable({
        head: [tableColumn],
        body: tableRows,
        startY: 35,
        theme: 'grid',
        headStyles: { fillColor: [78, 84, 200] },
        styles: { fontSize: 9 }
    });

    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.text(`Ingresos Estimados del Mes: $${totalMoney.toLocaleString('es-AR')}`, 14, finalY);
    doc.save(`Reporte_${monthName.replace(/\s+/g, '_')}.pdf`);
}

function calculateTotalPreview() {
    const start = document.getElementById('checkIn').value;
    const end = document.getElementById('checkOut').value;
    const price = parseFloat(document.getElementById('pricePerNight').value) || 0;
    const preview = document.getElementById('totalPreview');

    if (start && end && start <= end) {
        const nights = calculateNights(start, end);
        const total = nights * price;
        preview.innerText = `${nights} ${nights === 1 ? 'noche' : 'noches'} · Total: $${total.toLocaleString('es-AR')}`;
    } else {
        preview.innerText = "Total estimado: $0";
    }
}

function renderDailyAlerts() {
    const todayStr = getLocalToday();
    const container = document.getElementById('dailyAlerts');

    const checkIns = bookings.filter(b => b.start === todayStr);
    const checkOuts = bookings.filter(b => b.end === todayStr);

    let html = "";

    checkIns.forEach(b => {
        const waLink = buildWhatsAppLink(b.phone, b.guest, b.cabin);
        html += `
        <div class="alert-card alert-in">
            <div class="alert-main" onclick="editBooking('${b.id}')">
                <i class="fas fa-suitcase-rolling"></i>
                <div>
                    <div><strong>Entra:</strong> ${b.guest.split(' ')[0]}</div>
                    <small>${b.cabin}</small>
                </div>
            </div>
            ${waLink ? `<a class="icon-action-btn whatsapp" href="${waLink}" target="_blank" rel="noopener" title="WhatsApp"><i class="fab fa-whatsapp"></i></a>` : ''}
        </div>`;
    });

    checkOuts.forEach(b => {
        const waLink = buildWhatsAppLink(b.phone, b.guest, b.cabin);
        html += `
        <div class="alert-card alert-out">
            <div class="alert-main" onclick="editBooking('${b.id}')">
                <i class="fas fa-sign-out-alt"></i>
                <div>
                    <div><strong>Sale:</strong> ${b.guest.split(' ')[0]}</div>
                    <small>${b.cabin}</small>
                </div>
            </div>
            ${waLink ? `<a class="icon-action-btn whatsapp" href="${waLink}" target="_blank" rel="noopener" title="WhatsApp"><i class="fab fa-whatsapp"></i></a>` : ''}
        </div>`;
    });

    if (html === "") {
        html = `<div class="alert-card alert-empty">😴 Sin movimientos hoy</div>`;
    }

    container.innerHTML = html;
}