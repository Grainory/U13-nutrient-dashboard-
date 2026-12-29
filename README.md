# แดชบอร์ด Biomarkers Utopia 13

เว็บเดโมไม่ต้องติดตั้งแพ็กเกจ สำหรับแสดง Glucose ขณะอดอาหาร, Lactate, Sodium, Potassium, Chloride, pH และ serum osmolality พร้อมสร้างบันทึกจำลองทุก 12 ชั่วโมง

## วิธีเปิดใช้งาน

เปิด PowerShell ที่โฟลเดอร์หลักของโปรเจกต์ แล้วรัน:

```powershell
python nutrient_dashboard/server.py
```

เว็บจะเปิดที่ `http://127.0.0.1:8000/nutrient_dashboard/` กด Ctrl+C ใน PowerShell เพื่อหยุดเซิร์ฟเวอร์

## คำแนะนำ AI (ไม่บังคับ)

ปุ่ม AI ส่ง biomarkers และเฉพาะความรู้ที่เกี่ยวข้องกับค่าผิดช่วงสูงสุด 3 รายการจาก `knowledge_pool.json` ไปยัง OpenRouter ตัวเซิร์ฟเวอร์แสดงผลกระทบแบบสั้นและเลือกคำแนะนำอาหารเพียงหนึ่งข้อจาก pool เพื่อลดข้อความซ้ำและกันส่วนอาหารถูกตัด; โมเดลช่วยเสนอขั้นตอนติดตามหนึ่งประโยค ไม่ให้วินิจฉัยโรคหรือแนะนำยา/การรักษา อาหารเสริมระบุได้เฉพาะกรณีที่ pool อนุญาตและต้องให้ผู้ควบคุมการแพทย์ยืนยัน ใช้โมเดล `nvidia/nemotron-3-super-120b-a12b:free` คีย์ API อ่านจาก environment ฝั่งเซิร์ฟเวอร์ ห้ามใส่คีย์ไว้ใน HTML หรือ JavaScript

```powershell
$env:OPENROUTER_API_KEY = "ใส่คีย์ที่ยังใช้งานได้"
python nutrient_dashboard/server.py
```

หากไม่มีคีย์ ระบบยังสร้างสรุปและแนวทางจาก knowledge pool ในเครื่องได้ แต่ไม่มีประโยคติดตามจากโมเดล

## ข้อมูลและข้อจำกัด

- Potassium ค่าเริ่มต้นอ้างอิง CSV สุขภาพลูกเรือ C2 เมื่อมีข้อมูล ตัวชี้วัดอื่นเป็นข้อมูลสังเคราะห์สำหรับทดลองหน้าจอ ไม่ใช่ผลตรวจของคดี
- Osmolality ใช้เป็นตัวชี้วัดสมดุลน้ำ โดยช่วงอ้างอิง 275–295 mOsm/kg; ค่าในแดชบอร์ดเป็นข้อมูลจำลอง ไม่ใช่ผลตรวจเลือดจริง
- `knowledge_pool.json` สรุปหน้าที่ ผลที่อาจเกี่ยวข้องเมื่อค่าสูง/ต่ำ แนวทางอาหาร และแหล่งอ้างอิงของตัวชี้วัดทั้ง 7 ชนิด; ข้อเสนออาหารใช้เป็นแนวทางของเดโม ไม่ใช้แก้ค่าตรวจ และต้องตรวจข้อมูลโภชนาการรายเมนูจริงก่อนนำไปใช้
- สีเขียวใช้เมื่ออยู่ในช่วงแสดงผล, เหลืองเมื่ออยู่นอกช่วง และแดงเมื่อเกินขอบวิกฤตที่กำหนดต่อ biomarker; ค่าต่ำมากจะเป็นแดงด้วย ความยาวแถบปกติเทียบตำแหน่งในช่วงอ้างอิงและเริ่มที่ 70% เพื่อไม่ให้ค่าปกติดูเหมือนต่ำ ช่วงจริงขึ้นกับห้องปฏิบัติการ ชนิดตัวอย่าง และเวลาเก็บตัวอย่าง โดยเฉพาะ Glucose ซึ่งขึ้นกับการอดอาหารหรือเวลาเทียบกับมื้ออาหาร
- การจำลองขยับค่าเป็นรอบละ 12 ชั่วโมง มีความแปรปรวนสุ่ม และหยุดบันทึกเมื่อถึงวันเสียชีวิตที่ระบุในคดี

ช่วงแสดงผลและข้อมูลใน knowledge pool อ้างอิงจาก [MedlinePlus: Blood Glucose](https://medlineplus.gov/lab-tests/blood-glucose-test/), [Lactate](https://medlineplus.gov/lab-tests/lactate-test/), [Sodium](https://medlineplus.gov/lab-tests/sodium-blood-test/), [Potassium](https://medlineplus.gov/lab-tests/potassium-blood-test/), [Chloride](https://medlineplus.gov/lab-tests/chloride-blood-test/), [Arterial Blood Gas](https://medlineplus.gov/lab-tests/arterial-blood-gas-abg-test/) และ [Blood Osmolality](https://medlineplus.gov/ency/article/003463.htm), รวมถึง [NIH Office of Dietary Supplements: Potassium](https://ods.od.nih.gov/factsheets/Potassium-Consumer/). ใช้ประกอบการเรียนรู้ในเดโมเท่านั้น ไม่ใช่เกณฑ์วินิจฉัยหรือแผนรักษา
