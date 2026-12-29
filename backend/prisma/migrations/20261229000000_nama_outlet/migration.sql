-- Nama outlet tampil sebagai "Cahaya Cell" saja, karena aplikasi ini belum untuk banyak outlet.
-- Hanya mengubah nama bawaan; nama yang pernah diganti sendiri tidak disentuh. Aman dijalankan ulang.
UPDATE "outlets" SET "name" = 'Cahaya Cell', "updated_at" = now() WHERE "name" = 'Cahaya Cell (Outlet Utama)';
