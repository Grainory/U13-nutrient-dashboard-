# แดชบอร์ด Biomarkers Utopia 13 (Vercel Static Version)

เว็บเดโมสำหรับแสดง Glucose ขณะอดอาหาร, Lactate, Sodium, Potassium, Chloride, pH และ serum osmolality พร้อมสร้างบันทึกจำลองทุก 12 ชั่วโมง และระบบสุ่มสรุปคำแนะนำจาก `knowledge_pool.json` โดยไม่ต้องใช้เซิร์ฟเวอร์หรือ API key

## วิธี Deploy ขึ้น Vercel

1. คัดลอกไฟล์ `10_CREW_HEALTH_TREND_C2.csv` มาวางในโฟลเดอร์นี้ (ระดับเดียวกับ `index.html`, `app.js`, และ `knowledge_pool.json`)
2. อัปโหลดหรือ push โฟลเดอร์นี้ขึ้น GitHub / Vercel (Static Site)

## การเพิ่มข้อความใน Pool

แก้ไขไฟล์ `knowledge_pool.json` เพื่อเพิ่มตัวเลือกข้อความใน:
- `follow_ups.normal` / `warning` / `critical`
- `markers.<key>.high_effects` / `low_effects`
- `markers.<key>.high_foods` / `low_foods`

ทุกครั้งที่กดปุ่ม **ขอสรุปข้อมูล** ระบบจะสุ่มข้อความจาก pool และพยายามไม่ซ้ำข้อความเดิมติดกัน
