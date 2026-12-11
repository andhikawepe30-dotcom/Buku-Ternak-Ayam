# Security Specification — TernakKampung

## 1. Data Invariants
1. Setiap dokumen peternakan (`/farms/{userId}`) dan seluruh subkoleksinya (`coops`, `flocks`, `movements`, `eggLogs`, `incubators`, `incubatorBatches`, `feedingLogs`, `feedStocks`, `finances`, `sales`, `settings`) hanya boleh diakses oleh pemilik sah (`request.auth.uid == userId`) yang telah terverifikasi (`request.auth.token.email_verified == true`).
2. Field `ownerId` pada setiap dokumen harus selalu sama dengan `request.auth.uid` dan bersifat immutable setelah dibuat.
3. Field `createdAt` harus menggunakan `request.time` saat pembuatan dan bersifat immutable; `updatedAt` harus menggunakan `request.time` saat pembuatan dan pembaruan.
4. Seluruh subkoleksi mensyaratkan eksistensi dokumen induk `/farms/{userId}` melalui `exists()` (Master Gate).
5. Seluruh dokumen ID path divalidasi dengan regex `^[a-zA-Z0-9_\-]+$` dan panjang maksimal 128 karakter.
6. Seluruh field string memiliki batas panjang eksplisit (`.size()`), seluruh angka memiliki batas rentang yang masuk akal, dan array pada `FarmSettings.references` dibatasi maksimal 10 elemen serta diperiksa tipe elemen pertamanya.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Create**: Membuat dokumen di `/farms/userA/coops/c1` tanpa `request.auth`.
2. **Unverified Email Write**: Membuat dokumen saat `request.auth.token.email_verified == false`.
3. **Cross-Tenant Read (PII Leak)**: User B membaca `/farms/userA` (berisi email pemilik) atau `/farms/userA/finances/tx1`.
4. **Cross-Tenant List Scraping**: User B melakukan `list` pada `/farms/userA/sales`.
5. **Identity Spoofing**: User A membuat `FlockBatch` di `/farms/userA/flocks/f1` dengan `ownerId: "userB"`.
6. **Ghost / Shadow Field Injection**: User A mengirim payload `Coop` lengkap ditambah field tak dikenal `isAdmin: true` atau `extraCredit: 999`.
7. **OwnerId Mutation on Update**: User A memperbarui `Coop` dengan mengubah `ownerId` atau `createdAt`.
8. **Client Timestamp Forgery**: User A membuat dokumen dengan `createdAt` bertanggal masa lampau/depan bukan `request.time`.
9. **Path ID Poisoning**: User A menulis dokumen dengan ID sepanjang 500 karakter atau karakter terlarang (`../admin`).
10. **String Buffer / Denial-of-Wallet**: User A mengirim `notes` sepanjang 20.000 karakter ke `FinanceTransaction`.
11. **Terminal State Bypass on IncubatorBatch**: User A mengubah `status` kembali dari `'selesai'` ke `'aktif'` atau memodifikasi `entryDate` setelah selesai.
12. **Unbounded Array Injection**: User A mengirim 50 elemen ke `FarmSettings.references` atau elemen non-map di indeks pertama.
