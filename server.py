import http.server
import socketserver
import json
import os
import urllib.request
import urllib.parse
import urllib.error
from pathlib import Path

PORT = 8791
ACCESS_KEY = os.environ.get("SARAMIN_ACCESS_KEY", "")

BASE_DIR = Path(__file__).resolve().parent

with open(BASE_DIR / "types.json", encoding="utf-8") as f:
    TYPES_DATA = {t["code"]: t for t in json.load(f)["types"]}


def build_mock_jobs(careers, count):
    return [
        {
            "title": f"[예시] {careers[i % len(careers)]} 채용공고 {i + 1}",
            "company": "샘플 컴퍼니",
            "location": "서울 전체",
            "deadline": "상시채용",
            "url": "https://oapi.saramin.co.kr/",
        }
        for i in range(count)
    ]


def extract_text(value, key="name"):
    if isinstance(value, dict):
        return value.get(key, "")
    if value is None:
        return ""
    return str(value)


def fetch_saramin_jobs(mbti_code, count):
    type_info = TYPES_DATA.get(mbti_code)
    if not type_info:
        return {"error": "unknown_type"}, 400

    careers = type_info.get("careers", [])
    keywords = ",".join(careers[:2]) if careers else type_info.get("nickname", "")

    if not ACCESS_KEY:
        return {"mock": True, "keywords": keywords, "jobs": build_mock_jobs(careers or [type_info["nickname"]], count)}, 200

    query = urllib.parse.urlencode({
        "access-key": ACCESS_KEY,
        "keywords": keywords,
        "count": count,
        "sort": "pd",
    })
    url = f"https://oapi.saramin.co.kr/job-search?{query}"
    req = urllib.request.Request(url, headers={"Accept": "application/json"})

    try:
        with urllib.request.urlopen(req, timeout=6) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError) as e:
        return {"error": "saramin_request_failed", "detail": str(e)}, 502

    raw_jobs = raw.get("jobs", {}).get("job", [])
    if isinstance(raw_jobs, dict):
        raw_jobs = [raw_jobs]

    jobs = []
    for j in raw_jobs:
        position = j.get("position", {})
        company = j.get("company", {})
        jobs.append({
            "title": extract_text(position.get("title")),
            "company": extract_text(company.get("detail")) or extract_text(company),
            "location": extract_text(position.get("location")),
            "deadline": j.get("expiration-date", ""),
            "url": j.get("url", ""),
        })

    return {"mock": False, "keywords": keywords, "jobs": jobs}, 200


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/jobs":
            qs = urllib.parse.parse_qs(parsed.query)
            mbti_code = (qs.get("type", [""])[0] or "").upper()
            try:
                count = max(1, min(10, int(qs.get("count", ["4"])[0])))
            except ValueError:
                count = 4
            body, status = fetch_saramin_jobs(mbti_code, count)
            payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        super().do_GET()

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    os.chdir(BASE_DIR)
    key_status = "설정됨" if ACCESS_KEY else "미설정 (예시 데이터 모드)"
    print(f"SARAMIN_ACCESS_KEY: {key_status}")
    with socketserver.TCPServer(("", PORT), Handler) as httpd:
        print(f"Serving on http://localhost:{PORT}")
        httpd.serve_forever()
