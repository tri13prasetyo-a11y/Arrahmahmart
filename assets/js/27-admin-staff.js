/* Owner-only staff administration. All writes go through the protected
 * manage-staff Edge Function; never write admin_users from the browser.
 */
async function invokeStaffManager(body) {
    if (!sbClient || !hasStaffPermission('staff.manage') || currentAdminAal !== 'aal2') {
        throw new Error('Hanya owner dengan MFA terverifikasi yang dapat mengelola akun staf.');
    }
    const { data, error } = await sbClient.functions.invoke('manage-staff', { body });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return data;
}

async function loadStaffMembers() {
    const container = document.getElementById('admin-staff-list');
    if (!container) return;
    if (!hasStaffPermission('staff.manage')) {
        container.textContent = 'Akses hanya tersedia untuk owner dengan MFA aktif.';
        return;
    }

    container.innerHTML = '<p class="text-slate-400">Memuat daftar staf...</p>';
    try {
        const data = await invokeStaffManager({ action: 'list' });
        const members = Array.isArray(data.members) ? data.members : [];
        if (members.length === 0) {
            container.innerHTML = '<p class="text-slate-400">Belum ada akun staf tambahan.</p>';
            return;
        }

        container.innerHTML = members.map(member => {
            const roleLabel = member.role === 'owner' ? 'Owner'
                : member.role === 'manager' ? 'Manajer' : 'Staf';
            const statusLabel = member.is_active ? 'Aktif' : 'Dinonaktifkan';
            const statusClass = member.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500';
            const targetId = escapeHtml(String(member.user_id));
            const roleOptions = `
                <option value="staff" ${member.role === 'staff' ? 'selected' : ''}>Staf</option>
                <option value="manager" ${member.role === 'manager' ? 'selected' : ''}>Manajer</option>
            `;
            const controls = member.role === 'owner'
                ? '<span class="text-[10px] font-bold text-violet-700">Pemilik — tidak dapat diubah dari menu staf</span>'
                : `
                    <div class="flex flex-wrap items-center gap-2">
                        <select id="staff-role-${targetId}" class="border border-slate-200 rounded-lg px-2 py-1.5 bg-white text-[10px]">${roleOptions}</select>
                        <button type="button" onclick="updateStaffRole('${targetId}')" class="rounded-lg bg-sky-600 px-3 py-1.5 text-[10px] font-bold text-white">Simpan peran</button>
                        <button type="button" onclick="deactivateStaffMember('${targetId}','${escapeHtml(member.display_name || member.email || 'staf')}')" class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[10px] font-bold text-rose-700" ${member.is_active ? '' : 'disabled'}>Nonaktifkan</button>
                    </div>
                `;

            return `
                <article class="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                    <div class="flex flex-wrap items-start justify-between gap-2">
                        <div class="min-w-0">
                            <p class="font-bold text-slate-800">${escapeHtml(member.display_name || 'Tanpa nama')}</p>
                            <p class="text-[10px] text-slate-500 break-all">${escapeHtml(member.email || 'Email tidak tersedia')}</p>
                        </div>
                        <div class="flex gap-1.5">
                            <span class="rounded-full bg-violet-50 px-2 py-1 text-[9px] font-bold text-violet-700">${roleLabel}</span>
                            <span class="rounded-full px-2 py-1 text-[9px] font-bold ${statusClass}">${statusLabel}</span>
                        </div>
                    </div>
                    ${controls}
                </article>
            `;
        }).join('');
    } catch (error) {
        console.error('Load staff error:', error);
        container.innerHTML = `<p class="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-700">${escapeHtml(error.message || 'Gagal memuat daftar staf. Pastikan migrasi RBAC dan Edge Function sudah aktif.')}</p>`;
    }
}

async function inviteStaffMember() {
    const name = document.getElementById('staff-invite-name')?.value.trim() || '';
    const email = document.getElementById('staff-invite-email')?.value.trim().toLowerCase() || '';
    const role = document.getElementById('staff-invite-role')?.value || 'staff';

    if (!name || name.length > 80) {
        showToast('Nama staf wajib diisi (maksimal 80 karakter).', true);
        return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('Masukkan alamat email staf yang valid.', true);
        return;
    }
    if (!['staff', 'manager'].includes(role)) {
        showToast('Peran akun tidak valid.', true);
        return;
    }

    try {
        await invokeStaffManager({ action: 'invite', display_name: name, email, role });
        const nameInput = document.getElementById('staff-invite-name');
        const emailInput = document.getElementById('staff-invite-email');
        if (nameInput) nameInput.value = '';
        if (emailInput) emailInput.value = '';
        showToast('Undangan staf berhasil dikirim. Staf harus mengatur password melalui email.');
        await loadStaffMembers();
    } catch (error) {
        console.error('Invite staff error:', error);
        showToast(error.message || 'Gagal mengundang staf. Periksa konfigurasi email Supabase.', true);
    }
}

async function updateStaffRole(userId) {
    const role = document.getElementById(`staff-role-${userId}`)?.value;
    if (!['staff', 'manager'].includes(role)) return;
    if (!confirm('Ubah hak akses akun staf ini? Perubahan akan berlaku pada permintaan database berikutnya.')) return;

    try {
        await invokeStaffManager({ action: 'update', user_id: userId, role });
        showToast('Peran akun berhasil diperbarui.');
        await loadStaffMembers();
    } catch (error) {
        console.error('Update staff role error:', error);
        showToast(error.message || 'Gagal memperbarui peran akun.', true);
    }
}

async function deactivateStaffMember(userId, displayName) {
    if (!confirm(`Nonaktifkan akun ${displayName}? Akun tersebut akan kehilangan akses aplikasi dan database.`)) return;
    try {
        await invokeStaffManager({ action: 'deactivate', user_id: userId });
        showToast('Akun staf berhasil dinonaktifkan.');
        await loadStaffMembers();
    } catch (error) {
        console.error('Deactivate staff error:', error);
        showToast(error.message || 'Gagal menonaktifkan akun staf.', true);
    }
}


async function completeStaffInvitation() {
    const password = document.getElementById('staff-invite-password')?.value || '';
    const confirmPassword = document.getElementById('staff-invite-password-confirm')?.value || '';

    if (password.length < 12) {
        showToast('Password minimal 12 karakter.', true);
        return;
    }
    if (password !== confirmPassword) {
        showToast('Konfirmasi password tidak sama.', true);
        return;
    }

    const button = document.getElementById('staff-invite-complete-btn');
    if (button) {
        button.disabled = true;
        button.textContent = 'Mengaktifkan akun...';
    }

    try {
        const { error } = await sbClient.auth.updateUser({ password });
        if (error) throw error;

        // Remove the one-time invitation marker from the address bar.
        window.history.replaceState({}, document.title, window.location.pathname);
        showToast('Password berhasil dibuat. Akun staf sedang diverifikasi.');
        await checkAdminAuthState();
    } catch (error) {
        console.error('Staff invitation completion error:', error);
        showToast(error.message || 'Gagal mengaktifkan akun. Minta owner mengirim ulang undangan.', true);
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = 'Aktifkan akun';
        }
    }
}

