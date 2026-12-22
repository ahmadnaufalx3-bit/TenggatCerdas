# Security Specification — TenggatCerdas Cloud Sync

## 1. Data Invariants
1. Seluruh dokumen mata kuliah (`/users/{userId}/courses/{courseId}`), tugas (`/users/{userId}/tasks/{taskId}`), dan preferensi (`/users/{userId}/preferences/reminderSettings`) bersifat pribadi dan hanya dapat dibaca, dibuat, diubah, atau dihapus oleh pemilik sah (`request.auth.uid == userId`) yang telah terverifikasi emailnya (`request.auth.token.email_verified == true`).
2. `ownerId` pada dokumen wajib selalu identik dengan `userId` path dan `request.auth.uid`, serta tidak dapat diubah setelah dibuat.
3. Timestamp `createdAt` tidak dapat diubah setelah dokumen dibuat, dan `createdAt`/`updatedAt` wajib sama dengan `request.time`.
4. Seluruh ID path (`userId`, `courseId`, `taskId`) wajib cocok dengan `^[a-zA-Z0-9_\-]+$` dan berukuran `<= 128` karakter.
5. Seluruh array (`microTasks`, `firedMilestoneKeys`, `milestonesHours`) dibatasi ukurannya untuk mencegah pembengkakan dokumen.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Cross-User Read**: User B mencoba `get`/`list` `/users/userA/tasks`. -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: User dengan `email_verified: false` mencoba menulis course/task. -> `PERMISSION_DENIED`.
3. **Owner Spoofing on Create**: User A mengirim `ownerId: "userB"` pada `/users/userA/tasks/t1`. -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Payload task menyertakan field liar `isAdmin: true`. -> `PERMISSION_DENIED` (ditolak oleh `keys().hasOnly`).
5. **Immutable Field Tampering**: Update mengubah `ownerId` atau `createdAt`. -> `PERMISSION_DENIED`.
6. **Client Timestamp Spoofing**: Create mengirim `createdAt` mundur 1 tahun, bukan `request.time`. -> `PERMISSION_DENIED`.
7. **ID Poisoning**: `taskId` sepanjang 500 karakter atau mengandung spasi/karakter ilegal. -> `PERMISSION_DENIED`.
8. **String Exhaustion**: `title` tugas atau `notes` melebihi batas panjang (`240` / `2000`). -> `PERMISSION_DENIED`.
9. **Type Poisoning**: `estimatedMinutes` dikirim sebagai string `"45"` atau negatif `-10`. -> `PERMISSION_DENIED`.
10. **Array Flood**: `microTasks` dikirim sebanyak 100 elemen (`> 30`). -> `PERMISSION_DENIED`.
11. **Invalid Enum Value**: `priority: "SuperUrgent"` atau `cadence: "hourly"`. -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Query list pada path lain atau tanpa `ownerId == request.auth.uid`. -> `PERMISSION_DENIED`.
