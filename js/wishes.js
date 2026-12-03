(() => {
  // =====================================
  // 1. DIAGNOSTIC
  // =====================================
  const box = document.getElementById('wishes');

  if (!box) {
    console.error('Element #wishes tidak ditemukan.');
    return;
  }

  box.textContent = 'Memeriksa koneksi Supabase...';

  const config = window.WEDDING;

  if (!config) {
    box.textContent = 'ERROR: config.js tidak berhasil dimuat.';
    return;
  }

  if (!config.supabaseUrl || !config.supabasePublishableKey) {
    box.textContent = 'ERROR: URL atau Publishable Key kosong.';
    return;
  }

  if (!window.supabase?.createClient) {
    box.textContent = 'ERROR: Library Supabase tidak berhasil dimuat.';
    return;
  }

  // =====================================
  // 2. INITIALIZE SUPABASE
  // =====================================
  let db;

  try {
    db = window.supabase.createClient(
      config.supabaseUrl,
      config.supabasePublishableKey
    );
  } catch (error) {
    box.textContent = 'ERROR membuat koneksi: ' + error.message;
    return;
  }

  // =====================================
  // 3. ELEMENT REFERENCES
  // =====================================
  const el = id => document.getElementById(id);

  const wishForm = el('wishForm');
  const nameInput = el('name');
  const attendanceInput = el('attendance');
  const countInput = el('count');
  const messageInput = el('message');
  const statusBox = el('status');
  const submitButton = el('submitWish');

  const prevButton = el('wishesPrev');
  const nextButton = el('wishesNext');
  const pageInfo = el('wishesPageInfo');

  if (!wishForm || !nameInput || !attendanceInput ||
      !countInput || !messageInput || !submitButton) {
    box.textContent = 'ERROR: Ada elemen form RSVP yang tidak ditemukan.';
    return;
  }

  if (!prevButton || !nextButton || !pageInfo) {
    box.textContent = 'ERROR: Tombol pagination Wishes tidak ditemukan.';
    return;
  }

  // =====================================
  // 4. INVITATION VALIDATION
  // =====================================
  let invitationCode = '';
  let verifiedGuestName = '';
  let invitationVerified = false;

  wishForm.style.display = 'none';
  submitButton.disabled = true;

  async function validateInvitation() {
    const params = new URLSearchParams(window.location.search);

    invitationCode = params.get('code') || '';

    const guestStatus = document.getElementById('guestStatus');

    if (!invitationCode) {
      guestStatus.textContent = 'Kode undangan tidak ditemukan.';
      return false;
    }

    guestStatus.textContent = 'Memverifikasi undangan...';

    try {
      console.log('Memulai validasi undangan...');

      const { data, error } = await db.functions.invoke(
        'clever-endpoint',
        {
          body: {
            action: 'validate',
            code: invitationCode
          }
        }
      );

      console.log('Validation response:', data);
      console.log('Validation error:', error);

      if (error) {
        guestStatus.textContent =
          'Validasi gagal: ' + error.message;
        return false;
      }

      if (!data?.success || !data?.guest_name) {
        guestStatus.textContent =
          data?.error || 'Nama tamu tidak ditemukan.';
        return false;
      }

      verifiedGuestName = data.guest_name;
      invitationVerified = true;

      nameInput.value = verifiedGuestName;
      nameInput.readOnly = true;

      document.getElementById('guest').textContent =
        verifiedGuestName;

      guestStatus.textContent = '';

      wishForm.style.display = '';
      submitButton.disabled = false;

      console.log('Nama tamu berhasil ditampilkan:', verifiedGuestName);

      return true;

    } catch (error) {
      console.error('Validation exception:', error);

      guestStatus.textContent =
        'Kesalahan: ' + error.message;

      return false;
    }
  }

  // =====================================
  // 5. PAGINATION SETTINGS
  // =====================================
  const ITEMS_PER_PAGE = 3;
  let currentPage = 0;

  function updatePagination() {
    const items = Array.from(
      box.querySelectorAll(':scope > .wish')
    );

    const totalPages = Math.max(
      1,
      Math.ceil(items.length / ITEMS_PER_PAGE)
    );

    currentPage = Math.min(currentPage, totalPages - 1);

    items.forEach((item, index) => {
      const start = currentPage * ITEMS_PER_PAGE;
      const end = start + ITEMS_PER_PAGE;

      item.hidden = index < start || index >= end;
    });

    pageInfo.textContent =
      `${currentPage + 1} / ${totalPages}`;

    prevButton.disabled = currentPage === 0;
    nextButton.disabled = currentPage >= totalPages - 1;
  }

  prevButton.addEventListener('click', () => {
    if (currentPage > 0) {
      currentPage--;
      updatePagination();
    }
  });

  nextButton.addEventListener('click', () => {
    const totalPages = Math.max(
      1,
      Math.ceil(
        box.querySelectorAll(':scope > .wish').length /
        ITEMS_PER_PAGE
      )
    );

    if (currentPage < totalPages - 1) {
      currentPage++;
      updatePagination();
    }
  });

  // =====================================
  // 6. GUEST COUNT
  // =====================================
  const attendanceButtons =
    document.querySelectorAll('.attendance-button');

  function updateGuestCount() {
    const isAttending =
      attendanceInput.value === 'Hadir';

    countInput.disabled = !isAttending;

    if (!isAttending) {
      countInput.value = '0';
    } else if (
      Number(countInput.value) < 1 ||
      Number(countInput.value) > 4
    ) {
      countInput.value = '1';
    }
  }

  function updateAttendanceButtons() {
    attendanceButtons.forEach(button => {
      button.classList.toggle(
        'active',
        button.dataset.value === attendanceInput.value
      );
    });
  }

  attendanceButtons.forEach(button => {
    button.addEventListener('click', () => {
      attendanceInput.value = button.dataset.value;

      updateAttendanceButtons();
      updateGuestCount();
    });
  });

  attendanceInput.addEventListener('change', () => {
    updateAttendanceButtons();
    updateGuestCount();
  });

  updateAttendanceButtons();
  updateGuestCount();

  // =====================================
  // 7. LOAD WISHES
  // =====================================
  async function loadWishes() {
    box.textContent = 'Menghubungi database...';

    try {
      const wishes = [];
      const BATCH_SIZE = 25;
      let from = 0;
      let batch = [];

      // Ambil seluruh data secara bertahap
      do {
        const { data, error } = await db
          .from("wedding_wishes")
          .select("guest_name, attendance, guest_count, message, created_at, updated_at")
          .not("message", "is", null)
          .neq("message", "")
          .order("updated_at", { ascending: false })
          .range(from, from + BATCH_SIZE - 1);

        if (error) throw error;

        batch = data || [];
        wishes.push(...batch);
        from += BATCH_SIZE;

      } while (batch.length === BATCH_SIZE);

      // Hanya tampilkan ucapan yang benar-benar berisi teks
      const filteredWishes = wishes.filter(w =>
        String(w.message || '').trim().length > 0
      );

      box.replaceChildren();

      // Jika tidak ada ucapan valid
      if (filteredWishes.length === 0) {
        box.textContent = 'Belum ada ucapan. Jadilah yang pertama!';
        currentPage = 0;
        updatePagination();
        return;
      }

      // Buat kartu hanya dari wishes yang valid
      filteredWishes.forEach(w => {
        const card = document.createElement('article');
        card.className = 'wish';

        const title = document.createElement('strong');
        title.textContent = w.guest_name || 'Tamu Undangan';

        const meta = document.createElement('small');
        meta.textContent = `${w.attendance} · ${w.guest_count} tamu`;

        const date = document.createElement('span');
        date.className = 'wish-date';

        const updateDate = w.updated_at || w.created_at;

        if (updateDate) {
          date.textContent =
            new Date(updateDate).toLocaleString('id-ID', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              timeZone: 'Asia/Jakarta'
            }) + ' WIB';
        }

        const message = document.createElement('p');
        message.textContent = String(w.message).trim();

        const header = document.createElement('div');
        header.className = 'wish-header';
        header.style.display = 'flex';
        header.style.justifyContent = 'space-between';
        header.style.alignItems = 'baseline';
        header.style.gap = '10px';

        title.style.margin = '0';
        title.style.flex = '1';

        date.style.color = '#ffffff';
        date.style.fontStyle = 'italic';
        date.style.fontSize = '11px';
        date.style.fontFamily = getComputedStyle(message).fontFamily;
        date.style.fontWeight = getComputedStyle(message).fontWeight;
        date.style.textAlign = 'right';
        date.style.flexShrink = '0';

        header.append(title, date);
        card.append(header, meta, message);
        box.appendChild(card);
      });

      currentPage = 0;
      updatePagination();

      console.log(
        'Total wishes valid berhasil dimuat:',
        filteredWishes.length
      );

    } catch (error) {
      console.error('Load error:', error);
      box.textContent = 'CONNECTION ERROR: ' + error.message;
    }
  }

  // =====================================
  // 8. SUBMIT RSVP - UPDATE ONLY
  // =====================================
  wishForm.addEventListener('submit', async event => {
    event.preventDefault();

    if (!invitationVerified || !invitationCode) {
      statusBox.textContent =
        'Undangan belum berhasil diverifikasi.';
      return;
    }

    const attendance = attendanceInput.value;

    const guest_count =
      attendance === 'Tidak hadir'
        ? 0
        : Number(countInput.value);

    const message = messageInput.value.trim();

    if (!message) {
      statusBox.textContent = 'Ucapan wajib diisi.';
      return;
    }

    if (message.length > 500) {
      statusBox.textContent =
        'Ucapan maksimal 500 karakter.';
      return;
    }

    if (!['Hadir', 'Tidak hadir'].includes(attendance)) {
      statusBox.textContent =
        'Silakan pilih kehadiran.';
      return;
    }

    if (
      attendance === 'Hadir' &&
      (!Number.isInteger(guest_count) ||
       guest_count < 1 ||
       guest_count > 2)
    ) {
      statusBox.textContent =
        'Jumlah tamu harus 1 sampai 2.';
      return;
    }

    submitButton.disabled = true;
    statusBox.textContent = 'Menyimpan RSVP...';

    try {
      const { data, error } = await db.functions.invoke(
        'clever-endpoint',
        {
          body: {
            action: 'submit',
            code: invitationCode,
            attendance: attendance,
            guest_count: guest_count,
            message: message
          }
        }
      );

      if (error) {
        console.error('Submit error:', error);

        statusBox.textContent =
          'Gagal menyimpan RSVP: ' + error.message;

        return;
      }

      if (!data?.success) {
        statusBox.textContent =
          data?.error || 'Gagal menyimpan RSVP.';

        return;
      }

      statusBox.textContent =
        'Thank you! RSVP has been submitted.';

      // Pertahankan identitas tamu terdaftar
      nameInput.value = verifiedGuestName;

      // Muat ulang wishes
      await loadWishes();

    } catch (error) {
      console.error('Submit exception:', error);

      statusBox.textContent =
        'Kesalahan: ' + error.message;

    } finally {
      submitButton.disabled = false;
    }
  });

  // =====================================
  // 9. START
  // =====================================
  loadWishes();
  validateInvitation();

})();
