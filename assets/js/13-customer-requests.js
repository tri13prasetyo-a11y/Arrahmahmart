/* Product requests, WhatsApp helpers and image compression.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= REQUEST PRODUK & WA ADMIN =================
        function openAdminWaChat() {
            const adminWa = normalizeIdPhone(storeSettings.admin_wa || '6281234567890');
            const msg = `Assalamu'alaikum ${storeSettings.store_name || 'ArrahmahMart'}, saya ingin bertanya seputar produk/pesanan.`;
            window.open(`https://wa.me/${adminWa}?text=${encodeURIComponent(msg)}`, '_blank');
        }

        function openCustomerWaChat(phone, name) {
            const clean = normalizeIdPhone(phone);
            if (clean.length < 10) {
                showToast('Nomor WhatsApp pelanggan tidak valid.', true);
                return;
            }
            const msg = `Assalamu'alaikum Kak ${name || 'Pelanggan'}, kami dari *${storeSettings.store_name || 'ArrahmahMart'}*...`;
            window.open(`https://wa.me/${clean}?text=${encodeURIComponent(msg)}`, '_blank');
        }

        function openProductRequestModal() {
            const modal = document.getElementById('product-request-modal');
            if (!modal) return;
            if (verifiedCustomerPhone) {
                const ph = document.getElementById('req-cust-phone');
                if (ph && !ph.value) ph.value = verifiedCustomerPhone;
            }
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }

        function closeProductRequestModal() {
            const modal = document.getElementById('product-request-modal');
            if (!modal) return;
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }

        async function submitProductRequest() {
            if (blockPreviewWrite('Pengiriman request produk')) return;
            const customer_name = document.getElementById('req-cust-name')?.value.trim();
            const customer_phone = normalizeIdPhone(document.getElementById('req-cust-phone')?.value || '');
            const product_name = document.getElementById('req-prod-name')?.value.trim();
            const note = document.getElementById('req-prod-note')?.value.trim() || '';

            if (!customer_name || customer_phone.length < 10 || !product_name) {
                showToast('Lengkapi Nama, No. WA, dan Nama Produk yang diinginkan.', true);
                return;
            }
            try {
                const { error } = await sbClient.from('product_requests').insert([{
                    customer_name,
                    customer_phone,
                    product_name,
                    note,
                    status: 'Menunggu'
                }]);
                if (error) throw error;
                document.getElementById('req-prod-name').value = '';
                document.getElementById('req-prod-note').value = '';
                closeProductRequestModal();
                showToast('Request produk berhasil dikirim ke Admin!');
            } catch (e) {
                showToast('Gagal mengirim request: ' + (e.message || 'Coba lagi'), true);
            }
        }

        // ================= KOMPRESI GAMBAR HEMAT KUOTA =================
        function compressImageFile(file, maxWidth = 420, quality = 0.68) {
            return new Promise((resolve, reject) => {
                if (!file) return resolve('');
                const reader = new FileReader();
                reader.onload = ev => {
                    const img = new Image();
                    img.onload = () => {
                        const scale = Math.min(1, maxWidth / img.width);
                        const canvas = document.createElement('canvas');
                        canvas.width = Math.round(img.width * scale);
                        canvas.height = Math.round(img.height * scale);
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        resolve(canvas.toDataURL('image/jpeg', quality));
                    };
                    img.onerror = reject;
                    img.src = ev.target.result;
                };
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
        }
