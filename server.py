from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
import webbrowser

ROOT = Path(__file__).resolve().parent.parent
ADDRESS = "127.0.0.1"
PORT = 8000
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_MODEL = "nvidia/nemotron-3-super-120b-a12b:free"
KNOWLEDGE_POOL = json.loads(Path(__file__).with_name("knowledge_pool.json").read_text(encoding="utf-8"))


def _marker_key(item):
    if item.get("key") in KNOWLEDGE_POOL["markers"]:
        return item["key"]
    by_name = {entry["name"].lower(): key for key, entry in KNOWLEDGE_POOL["markers"].items()}
    return by_name.get(str(item.get("name", "")).lower())


def _abnormal_priority(item):
    status = str(item.get("status", ""))
    score = 1000 if "ขอบวิกฤต" in status else 0
    reference = item.get("reference_range")
    try:
        value = float(item.get("value"))
        low, high = (float(reference[0]), float(reference[1]))
        width = max(high - low, 1e-9)
        score += (low - value) / width if value < low else (value - high) / width if value > high else 0
    except (TypeError, ValueError, IndexError):
        pass
    return score


def _section_heading(line):
    clean = line.strip().lstrip("#•*- ").replace("**", "")
    for title in ("จุดสำคัญ", "อาหารแนะนำ", "ติดตาม", "การติดตาม"):
        if clean == title or clean.startswith(f"{title}:") or clean.startswith(f"{title}："):
            return title
    return None


def _enforce_biomarker_findings(suggestion, biomarkers):
    normal_statuses = ("อยู่ในช่วงปกติ", "ไม่มีข้อมูล")
    abnormal = [
        item for item in biomarkers
        if isinstance(item, dict) and item.get("status") not in normal_statuses
    ]
    lines = suggestion.splitlines()

    # Keep only the actionable non-finding sections from the model. The numeric
    # finding headings and values are generated here so none can be omitted.
    extras = []
    active = None
    for line in lines:
        heading = _section_heading(line)
        if heading:
            active = heading
            if heading in ("ติดตาม", "การติดตาม", "อาหารแนะนำ"):
                extras.append((heading, []))
                inline = line.strip().split(":", 1)
                if len(inline) == 2 and inline[1].strip():
                    extras[-1][1].append(inline[1].strip())
            continue
        if active in ("ติดตาม", "การติดตาม", "อาหารแนะนำ") and extras:
            extras[-1][1].append(line.strip())

    result = []
    if not abnormal:
        result.append("ทุกค่าอยู่ในช่วงปกติ:\nไม่มีค่าผิดช่วงที่ต้องเน้น")
        follow_up = next((" ".join(details).strip() for title, details in extras if title in ("ติดตาม", "การติดตาม") and any(details)), "")
        if len(follow_up) > 220:
            follow_up = ""
        result.append(f"ติดตาม:\n{follow_up or 'ติดตามตามรอบปกติและทวนเซนเซอร์เมื่อมีความผิดปกติ'}")
        return "\n\n".join(result)

    abnormal.sort(key=_abnormal_priority, reverse=True)
    prioritized = abnormal[:3]
    thai_names = {
        "Glucose": "กลูโคส", "Lactate": "แลคเตต", "Sodium": "โซเดียม",
        "Potassium": "โพแทสเซียม", "Chloride": "คลอไรด์", "pH": "pH",
        "Osmolality": "ออสโมลาลิตี",
    }
    for item in prioritized:
        knowledge = KNOWLEDGE_POOL["markers"].get(_marker_key(item), {})
        name = str(item.get("thai_name") or knowledge.get("thai_name") or thai_names.get(str(item.get("name")), item.get("name", "Biomarker")))
        value = item.get("value", "—")
        unit = str(item.get("unit", ""))
        reference = item.get("reference_range", [])
        range_text = "–".join(str(part) for part in reference) if isinstance(reference, list) else str(reference)
        status = str(item.get("status", "นอกช่วง"))
        direction = "สูง" if "สูงกว่า" in status else "ต่ำ" if "ต่ำกว่า" in status else "ผิดปกติ"
        effect_key = "high_effect" if "สูงกว่า" in status else "low_effect"
        effect = knowledge.get("brief_" + effect_key, "ค่านี้ผิดช่วงอ้างอิงและควรประเมินร่วมกับข้อมูลอื่น")
        result.append(f"{name} {direction}:\n{value} {unit} — {status} (ช่วงอ้างอิง {range_text})\nผลที่อาจเกี่ยวข้อง: {effect}".strip())

    omitted = len(abnormal) - len(prioritized)
    if omitted:
        result.append(f"มีค่าผิดช่วงอื่นอีก {omitted} รายการ; ดูสถานะทั้งหมดจากแถบ biomarker")

    food_candidates = []
    for item in abnormal:
        key = _marker_key(item)
        knowledge = KNOWLEDGE_POOL["markers"].get(key, {})
        status = str(item.get("status", ""))
        direction = "สูง" if "สูงกว่า" in status else "ต่ำ"
        rank = int(knowledge.get("food_priority", 0))
        if "ขอบวิกฤต" in status and key in ("potassium", "sodium"):
            rank += 150
        if rank > 0:
            food_candidates.append((rank, item, knowledge, direction))
    if food_candidates:
        food_candidates.sort(key=lambda candidate: candidate[0], reverse=True)
        food_lines = []
        seen = set()
        for _, item, knowledge, direction in food_candidates:
            key = _marker_key(item)
            if key in seen:
                continue
            seen.add(key)
            food = knowledge.get("brief_high_food" if direction == "สูง" else "brief_low_food", "")
            if food:
                name = str(item.get("thai_name") or knowledge.get("thai_name") or item.get("name", "ตัวชี้วัด"))
                food_lines.append(f"{name} {direction}: {food}")
            if len(food_lines) == 3:
                break
        if not food_lines:
            food_lines.append("คงอาหารอวกาศมื้อปกติตามแผน; ตรวจฉลากและให้ผู้ควบคุมการแพทย์ประเมินก่อนปรับอาหาร")
        result.append("อาหารแนะนำ:\n" + "\n".join(food_lines))

    follow_up = next((" ".join(details).strip() for title, details in extras if title in ("ติดตาม", "การติดตาม") and any(details)), "")
    if len(follow_up) > 220:
        follow_up = ""
    if not follow_up:
        critical = any("ขอบวิกฤต" in str(item.get("status", "")) for item in abnormal)
        follow_up = (
            "แจ้งผู้ควบคุมการแพทย์และตรวจยืนยันตามโปรโตคอลทันทีเมื่อพบค่าขอบวิกฤต."
            if critical else
            "ตรวจค่าที่ผิดช่วงและเซนเซอร์ซ้ำตามรอบ; ทบทวนแนวโน้มกับผู้ควบคุมก่อนปรับแผนอาหาร."
        )
    result.append(f"ติดตาม:\n{follow_up}")
    return "\n\n".join(result)


class DashboardHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

    def do_POST(self):
        if self.path != "/api/suggestion":
            self.send_error(404)
            return

        biomarkers = []
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 1 or length > 12000:
                self.send_json(400, {"error": "ขนาดข้อมูลคำขอไม่ถูกต้อง"})
                return
            payload = json.loads(self.rfile.read(length))
            biomarkers = payload.get("biomarkers", [])
            if not isinstance(biomarkers, list) or len(biomarkers) > 10:
                self.send_json(400, {"error": "รูปแบบข้อมูล biomarkers ไม่ถูกต้อง"})
                return

            api_key = os.environ.get("OPENROUTER_API_KEY")
            if not api_key:
                self.send_json(200, {"suggestion": _enforce_biomarker_findings("", biomarkers)})
                return

            abnormal_for_context = [item for item in biomarkers if isinstance(item, dict) and item.get("status") not in ("อยู่ในช่วงปกติ", "ไม่มีข้อมูล")]
            abnormal_for_context.sort(key=_abnormal_priority, reverse=True)
            knowledge_context = []
            for item in abnormal_for_context[:3]:
                if not isinstance(item, dict) or item.get("status") in ("อยู่ในช่วงปกติ", "ไม่มีข้อมูล"):
                    continue
                key = _marker_key(item)
                knowledge = KNOWLEDGE_POOL["markers"].get(key, {})
                if not knowledge:
                    continue
                direction = "สูง" if "สูงกว่า" in str(item.get("status", "")) else "ต่ำ"
                knowledge_context.append({
                    "key": key,
                    "possible_effect": knowledge["brief_high_effect" if direction == "สูง" else "brief_low_effect"],
                    "food_guidance": knowledge["brief_high_food" if direction == "สูง" else "brief_low_food"],
                })
            user_data = {"biomarkers": biomarkers, "knowledge_pool": knowledge_context}
            request_body = {
                "model": OPENROUTER_MODEL,
                "temperature": 0.2,
                "max_tokens": 720,
                "reasoning": {"effort": "none"},
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "คุณเป็นผู้ช่วยติดตาม biomarkers สำหรับเดโม ตอบภาษาไทยให้สั้นจาก knowledge_pool ที่ให้มาเท่านั้น. "
                            "กล่าวถึงไม่เกิน 3 ประเด็นที่สำคัญสุด; ห้ามถอด knowledge_pool ทั้งหมดหรือแต่งข้อมูล. "
                            "ถ้าทุกค่าอยู่ในช่วง ให้บอกว่าไม่มีค่าผิดช่วงที่ต้องเน้นและไม่ต้องแนะนำอาหาร. "
                            "ถ้ามีค่าผิดช่วง ให้เลือกไม่เกิน 3 ประเด็นที่สำคัญที่สุด โดยเรียงค่าวิกฤตก่อน; ไม่ต้องแจกแจงคลังความรู้ทั้งหมด. "
                            "ใช้หัวข้อแยกตาม biomarker เช่น กลูโคสสูง:, แลคเตตต่ำ:, โซเดียมสูง:, คลอไรด์ต่ำ:, ออสโมลาลิตีต่ำ: ห้ามใช้หัวข้อรวม จุดสำคัญ:. "
                            "ใต้แต่ละหัวข้อให้ระบุผล หน่วย ช่วงอ้างอิง และเหตุผลสั้น ๆ. ใช้หัวข้อติดตาม: และอาหารแนะนำ: เฉพาะเมื่อมีเนื้อหา. "
                            "ตอบเฉพาะหัวข้อ ติดตาม: หนึ่งประโยคสั้น ไม่เกิน 30 คำ; ปล่อยให้ระบบสร้างสรุปและอาหารจาก knowledge pool. "
                            "ห้ามกล่าวว่าอาหารรักษาหรือแก้ค่าตรวจ; อาหารเสริมชั่วคราวใช้เฉพาะกรณี/เงื่อนไขที่ระบุใน knowledge_pool และให้ผู้ควบคุมการแพทย์ยืนยันชนิดกับขนาด. "
                            "ไม่กล่าวว่าอาหารทำให้ค่าตรวจเปลี่ยน และไม่ใส่ข้อความเตือนซ้ำ ๆ. ห้ามวินิจฉัยโรคหรือแนะนำยา/การรักษา/อาหารเสริม"
                        ),
                    },
                    {"role": "user", "content": json.dumps(user_data, ensure_ascii=False)},
                ],
            }
            request = Request(
                OPENROUTER_URL,
                data=json.dumps(request_body).encode("utf-8"),
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with urlopen(request, timeout=60) as response:
                response_text = response.read().decode("utf-8")
            try:
                result = json.loads(response_text)
            except json.JSONDecodeError:
                self.send_json(502, {"error": "OpenRouter ส่งคำตอบที่ไม่ใช่ JSON กลับมา"})
                return

            api_error = result.get("error") if isinstance(result, dict) else None
            if api_error:
                self.send_json(200, {"suggestion": _enforce_biomarker_findings("", biomarkers)})
                return

            choices = result.get("choices", []) if isinstance(result, dict) else []
            choice = choices[0] if choices and isinstance(choices[0], dict) else {}
            message = choice.get("message", {})
            content = message.get("content") if isinstance(message, dict) else None
            if isinstance(content, list):
                suggestion = "\n".join(
                    part.get("text", "") for part in content
                    if isinstance(part, dict) and part.get("type") in ("text", "output_text")
                )
            elif isinstance(content, dict):
                suggestion = content.get("text", "")
            else:
                suggestion = content if isinstance(content, str) else ""
            if not suggestion.strip() or choice.get("finish_reason") == "length":
                suggestion = ""
            suggestion = _enforce_biomarker_findings(suggestion, biomarkers)
            self.send_json(200, {"suggestion": suggestion.strip()[:5000]})
        except HTTPError as error:
            if biomarkers:
                self.send_json(200, {"suggestion": _enforce_biomarker_findings("", biomarkers)})
            else:
                self.send_json(502, {"error": f"OpenRouter ตอบกลับด้วยสถานะ {error.code}"})
        except (URLError, TimeoutError):
            if biomarkers:
                self.send_json(200, {"suggestion": _enforce_biomarker_findings("", biomarkers)})
            else:
                self.send_json(502, {"error": "เชื่อมต่อบริการ AI ไม่สำเร็จ กรุณาลองอีกครั้ง"})
        except json.JSONDecodeError:
            self.send_json(400, {"error": "ข้อมูลคำขอไม่ใช่ JSON ที่ถูกต้อง"})
        except (UnicodeDecodeError, TypeError, AttributeError):
            if biomarkers:
                self.send_json(200, {"suggestion": _enforce_biomarker_findings("", biomarkers)})
            else:
                self.send_json(502, {"error": "รูปแบบคำตอบจากบริการ AI ไม่ถูกต้อง"})

    def send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

if __name__ == "__main__":
    handler = lambda *args, **kwargs: DashboardHandler(*args, directory=str(ROOT), **kwargs)
    url = f"http://{ADDRESS}:{PORT}/nutrient_dashboard/"
    print(f"กำลังเปิดแดชบอร์ดที่ {url} (กด Ctrl+C เพื่อหยุด)")
    webbrowser.open(url)
    ThreadingHTTPServer((ADDRESS, PORT), handler).serve_forever()
