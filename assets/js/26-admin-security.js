/* Admin MFA and session assurance.
 * Sensitive RLS policies require Supabase AAL2. UI checks are only convenience;
 * PostgreSQL remains the authorization boundary.
 */
let pendingAdminTotpFactorId = null;
let pendingAdminLoginChallenge = null;

async function refreshAdminSecurityState() {
    if (!sbClient || !isAdminLoggedIn) return;

    try {
        const [aalResult, factorsResult] = await Promise.all([
            sbClient.auth.mfa.getAuthenticatorAssuranceLevel(),
            sbClient.auth.mfa.listFactors()
        ]);
        if (aalResult.error) throw aalResult.error;
        if (factorsResult.error) throw factorsResult.error;

        currentAdminAal = aalResult.data?.currentLevel || 'aal1';
        const verifiedTotp = (factorsResult.data?.totp || []).filter(factor => factor.status === 'verified');
        const status = document.getElementById('admin-mfa-status');
        const startBtn = document.getElementById('admin-mfa-start-btn');
        const panel = document.getElementById('admin-mfa-enroll-panel');

        if (verifiedTotp.length > 0) {
            if (startBtn) startBtn.classList.add('hidden');
            if (panel) panel.classList.add('hidden');
            if (status) {
                status.className = currentAdminAal === 'aal2'
                    ? 'rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900'
                    : 'rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900';
                status.textContent = currentAdminAal === 'aal2'
                    ? 'MFA aktif dan sesi saat ini sudah diverifikasi. Fitur sensitif dapat digunakan sesuai jabatan.'
                    : 'MFA sudah terdaftar. Masukkan kode Authenticator setelah login untuk membuka fitur sensitif.';
            }
        } else {
            if (startBtn) startBtn.classList.remove('hidden');
            if (status) {
                status.className = 'rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900';
                status.textContent = 'MFA belum aktif. Perubahan produk, promo, pesanan dan akses data sensitif dikunci sampai akun menyelesaikan verifikasi Authenticator.';
            }
        }

        if (typeof applyStaffPermissionsToUI === 'function') applyStaffPermissionsToUI();
    } catch (error) {
        console.error('Admin MFA status error:', error);
        const status = document.getElementById('admin-mfa-status');
        if (status) {
            status.className = 'rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900';
            status.textContent = 'Status MFA belum dapat diperiksa. Fitur sensitif tetap terkunci sampai status dapat diverifikasi.';
        }
        currentAdminAal = 'aal1';
        if (typeof applyStaffPermissionsToUI === 'function') applyStaffPermissionsToUI();
    }
}

async function startAdminMfaEnrollment() {
    if (!sbClient || !isAdminLoggedIn) return;
    const button = document.getElementById('admin-mfa-start-btn');
    if (button) {
        button.disabled = true;
        button.textContent = 'Menyiapkan Authenticator...';
    }

    try {
        const { data: factorsData, error: factorsError } = await sbClient.auth.mfa.listFactors();
        if (factorsError) throw factorsError;

        const verified = (factorsData?.totp || []).find(factor => factor.status === 'verified');
        if (verified) {
            showToast('Akun ini sudah memiliki Authenticator terverifikasi.');
            await refreshAdminSecurityState();
            return;
        }

        // Clean up abandoned, unverified enrollments before creating a new one.
        for (const factor of (factorsData?.totp || []).filter(item => item.status !== 'verified')) {
            await sbClient.auth.mfa.unenroll({ factorId: factor.id });
        }

        const { data, error } = await sbClient.auth.mfa.enroll({
            factorType: 'totp',
            friendlyName: 'ArrahmahMart Admin'
        });
        if (error) throw error;

        pendingAdminTotpFactorId = data.id;
        const qr = document.getElementById('admin-mfa-qr');
        const secret = document.getElementById('admin-mfa-secret');
        const panel = document.getElementById('admin-mfa-enroll-panel');
        if (qr) {
            const qrValue = data.totp?.qr_code || '';
            qr.src = qrValue.startsWith('data:')
                ? qrValue
                : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrValue)}`;
        }
        if (secret) secret.textContent = data.totp?.secret || '';
        if (panel) panel.classList.remove('hidden');
        document.getElementById('admin-mfa-enroll-code')?.focus();
        showToast('Pindai QR menggunakan aplikasi Authenticator, lalu masukkan kode 6 digit.');
    } catch (error) {
        console.error('Admin MFA enrollment error:', error);
        showToast('Gagal menyiapkan MFA: ' + (error.message || 'Periksa konfigurasi Supabase Auth.'), true);
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = 'Aktifkan Authenticator';
        }
    }
}

async function verifyAdminMfaEnrollment() {
    const code = String(document.getElementById('admin-mfa-enroll-code')?.value || '').replace(/\D/g, '');
    if (!pendingAdminTotpFactorId || code.length !== 6) {
        showToast('Masukkan kode Authenticator 6 digit.', true);
        return;
    }

    const button = document.getElementById('admin-mfa-verify-btn');
    if (button) {
        button.disabled = true;
        button.textContent = 'Memverifikasi...';
    }

    try {
        const { data: challenge, error: challengeError } = await sbClient.auth.mfa.challenge({
            factorId: pendingAdminTotpFactorId
        });
        if (challengeError) throw challengeError;

        const { error: verifyError } = await sbClient.auth.mfa.verify({
            factorId: pendingAdminTotpFactorId,
            challengeId: challenge.id,
            code
        });
        if (verifyError) throw verifyError;

        pendingAdminTotpFactorId = null;
        const codeInput = document.getElementById('admin-mfa-enroll-code');
        if (codeInput) codeInput.value = '';
        await sbClient.auth.refreshSession();
        await refreshAdminSecurityState();
        await syncFromCloud(false);
        showToast('MFA berhasil diaktifkan. Akses sensitif sekarang terlindungi.');
        if (typeof syncAdminPrivateTables === 'function') await syncAdminPrivateTables();
        if (typeof switchAdminTab === 'function') switchAdminTab(getDefaultAdminTab());
    } catch (error) {
        console.error('Admin MFA verification error:', error);
        showToast('Kode Authenticator salah atau kedaluwarsa. Coba lagi.', true);
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = 'Verifikasi & Aktifkan MFA';
        }
    }
}

async function beginAdminMfaChallenge() {
    if (!sbClient || !isAdminLoggedIn) return false;

    try {
        const { data: aal, error: aalError } = await sbClient.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aalError) throw aalError;
        currentAdminAal = aal?.currentLevel || 'aal1';

        if (aal?.nextLevel !== 'aal2' || aal.currentLevel === 'aal2') {
            document.getElementById('admin-login-mfa-panel')?.classList.add('hidden');
            return false;
        }

        const { data: factors, error: factorsError } = await sbClient.auth.mfa.listFactors();
        if (factorsError) throw factorsError;
        const factor = (factors?.totp || []).find(item => item.status === 'verified');
        if (!factor) {
            document.getElementById('admin-login-mfa-panel')?.classList.add('hidden');
            return false;
        }

        const { data: challenge, error: challengeError } = await sbClient.auth.mfa.challenge({
            factorId: factor.id
        });
        if (challengeError) throw challengeError;

        pendingAdminLoginChallenge = {
            factorId: factor.id,
            challengeId: challenge.id
        };
        document.getElementById('admin-login-mfa-panel')?.classList.remove('hidden');
        document.getElementById('admin-login-mfa-code')?.focus();
        showToast('Masukkan kode Authenticator untuk melanjutkan.');
        return true;
    } catch (error) {
        console.error('Admin MFA challenge error:', error);
        showToast('Verifikasi dua langkah gagal dimulai. Fitur sensitif tetap terkunci.', true);
        return false;
    }
}

async function verifyAdminLoginMfa() {
    const code = String(document.getElementById('admin-login-mfa-code')?.value || '').replace(/\D/g, '');
    if (!pendingAdminLoginChallenge || code.length !== 6) {
        showToast('Masukkan kode Authenticator 6 digit.', true);
        return;
    }

    const button = document.getElementById('admin-login-mfa-btn');
    if (button) {
        button.disabled = true;
        button.textContent = 'Memverifikasi...';
    }

    try {
        const { error } = await sbClient.auth.mfa.verify({
            factorId: pendingAdminLoginChallenge.factorId,
            challengeId: pendingAdminLoginChallenge.challengeId,
            code
        });
        if (error) throw error;

        pendingAdminLoginChallenge = null;
        const input = document.getElementById('admin-login-mfa-code');
        if (input) input.value = '';
        document.getElementById('admin-login-mfa-panel')?.classList.add('hidden');
        await sbClient.auth.refreshSession();
        await checkAdminAuthState();
        showToast('Verifikasi MFA berhasil.');
    } catch (error) {
        console.error('Admin MFA login verification error:', error);
        showToast('Kode Authenticator salah atau kedaluwarsa.', true);
    } finally {
        if (button) {
            button.disabled = false;
            button.textContent = 'Verifikasi & Lanjutkan';
        }
    }
}
