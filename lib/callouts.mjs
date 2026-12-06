// "Chữ nhấn": chữ hiệu ứng lớn giữa màn hình ở đoạn quan trọng (vẽ ở src/CaptionedVideo/Callouts.tsx)
import { getAiConfig } from "./settings.mjs";
import { askClaudeCode, claudeCodeStatus } from "./claude-code.mjs";
import { LAYOUT_CATALOG, LAYOUT_IDS, TEMPLATE_CATALOG, TEMPLATE_IDS } from "./template-catalog.mjs";

/** danh sách mẫu chữ + bố cục để đưa vào lời dặn cho Claude */
export const STYLE_GUIDE =
  TEMPLATE_CATALOG.map((t) => `- "${t.id}": ${t.use}`).join("\n") +
  "\n\nBố cục (\"layout\", tuỳ chọn — bỏ trống = bố cục mặc định của mẫu; 8 mẫu gốc không đổi bố cục):\n" +
  LAYOUT_CATALOG.map((l) => `- "${l.id}": ${l.label}`).join("\n");

// khớp CALLOUT_STYLES trong src/CaptionedVideo/Callouts.tsx
export const CALLOUT_STYLES = [
  ...TEMPLATE_IDS,
  "red", "neon", "gold", "type", "banner", "pop", "outline", "editorial", "stamp",
];
export { TEMPLATE_IDS, LAYOUT_IDS };
const MAX_TEXT = 40;

// tâm khối chữ (0..1) + cỡ; khớp CALLOUT_DEFAULT_POS trong src/CaptionedVideo/Callouts.tsx
export const DEFAULT_POS = { x: 0.5, y: 0.3, scale: 1 };
const num = (v, lo, hi, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};

const str = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_TEXT) : "");

/** Làm sạch danh sách chữ nhấn; giữ thứ tự người dùng (không tự sắp xếp khi đang gõ) */
export function cleanCallouts(list, durationSec = Infinity) {
  return (Array.isArray(list) ? list : [])
    .map((c) => ({
      at: Math.max(0, Math.min(Number(c?.at) || 0, Math.max(0, durationSec - 1))),
      sec: Math.max(1.5, Math.min(8, Number(c?.sec) || 3.5)),
      style: CALLOUT_STYLES.includes(c?.style) ? c.style : "red",
      top: str(c?.top),
      main: str(c?.main),
      sub: str(c?.sub),
      x: num(c?.x, 0.1, 0.9, DEFAULT_POS.x),
      y: num(c?.y, 0.05, 0.95, DEFAULT_POS.y),
      scale: num(c?.scale, 0.5, 1.5, DEFAULT_POS.scale),
      ...(LAYOUT_IDS.includes(c?.layout) ? { layout: c.layout } : {}),
    }))
    .filter((c) => c.main || c.top || c.sub);
}

/** Gom phụ đề từng chữ thành câu có mốc thời gian (giây) để đưa cho Claude đọc */
export function sentencesFromCaptions(captions) {
  const out = [];
  let cur = null;
  for (const c of captions || []) {
    const text = String(c.text ?? "").trim();
    if (!text) continue;
    const gap = cur ? c.startMs - cur.endMs : 0;
    if (!cur || gap > 700 || cur.endMs - cur.startMs > 9000) {
      if (cur) out.push(cur);
      cur = { startMs: c.startMs, endMs: c.endMs, text };
    } else {
      cur.endMs = c.endMs;
      cur.text += " " + text;
    }
    if (/[.?!…]$/.test(text)) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out.map((s) => ({ start: s.startMs / 1000, end: s.endMs / 1000, text: s.text }));
}

const SYSTEM = `Bạn là editor video TikTok cho môi giới bất động sản Việt Nam.
Đọc lời thoại có mốc thời gian (giây) và chọn các đoạn QUAN TRỌNG NHẤT để gắn "chữ nhấn" — chữ hiệu ứng lớn giữa màn hình.

Mỗi chữ nhấn có 3 dòng:
- "top": chữ viết tay nhỏ phía trên, 1–3 từ (có thể để trống "")
- "main": chữ đậm chính, 1–3 từ, ngắn và mạnh — BẮT BUỘC
- "sub": chữ viết tay phía dưới, 2–5 từ (có thể để trống "")
Ví dụ: {"top":"Vị trí","main":"Đắc địa","sub":"Nhịp sống phồn thịnh"} · {"top":"","main":"Căn hộ","sub":"Đáng sống"}

Kiểu ("style") — có 104 mẫu, chọn mẫu có công dụng khớp nội dung từng ý. ĐA DẠNG: mỗi mẫu tối đa 1 lần/video, dùng ≥ 4 nhóm và ≥ 4 bố cục ("layout") khác nhau; đừng chỉ quanh quẩn các mẫu quen (marble, luxgold, bigyellow, bignumber, framegold, framewhite, warning, question, headline…) — tìm mẫu chuyên dụng hơn trong cùng nhóm:
${STYLE_GUIDE}
KHÔNG dùng các kiểu cũ (red, neon, gold, type, banner, pop, outline, editorial, stamp) — người dùng đã bỏ.

Quy tắc bắt buộc:
1. CHỈ dùng thông tin có trong lời thoại hoặc phần "Thông tin dự án". Không bịa số liệu, giá, diện tích, pháp lý, tên dự án.
2. Không viết cam kết lợi nhuận, "chắc chắn tăng giá", "số 1", "duy nhất", "rẻ nhất" hay lời dễ vi phạm quy định quảng cáo bất động sản.
3. Chỉ chọn Ý CHÍNH thật sự (luận điểm, dữ kiện then chốt, kết luận, lời kêu gọi) — không gắn cho câu dẫn, câu đệm, câu lặp ý. Thà ít mà trúng.
Tiếng Việt có dấu đầy đủ. Mỗi dòng tối đa 20 ký tự. Không chép nguyên câu nói — rút gọn thành cụm gợi cảm xúc.
4. "at" = giây bắt đầu, lấy đúng mốc đầu câu tương ứng; "sec" từ 2.5 đến 4.5.
5. Không đặt trước giây {HOOK_END}. Các chữ nhấn cách nhau ít nhất 4 giây. Chọn {MIN}–{MAX} chữ nhấn; 2 chữ nhấn liền nhau không dùng cùng kiểu.
6. Chỉ trả về JSON, không giải thích: {"callouts":[{"at":number,"sec":number,"style":string,"layout":string,"top":string,"main":string,"sub":string,"why":string}]}`;

/** Gọi Claude, trả về JSON trong câu trả lời */
// ccModel: model khi chạy qua Claude Code. Mặc định "opus" (bản mạnh nhất, giống em làm tay trong hội thoại).
export async function askClaudeJson(system, user, maxTokens = 2000, { ccModel = "opus", timeoutMs = 10 * 60_000 } = {}) {
  const { key, model, off } = getAiConfig();
  if (off) throw new Error("Claude đang tắt (⚙ Cài đặt → Claude tự dựng video).");
  // ưu tiên Claude Code đã đăng nhập trên máy (dùng gói Claude đang có, không tốn phí API)
  const cc = await claudeCodeStatus();
  if (cc.ok && cc.loggedIn) {
    try {
      return await askClaudeCode(system, user, { model: ccModel, timeoutMs });
    } catch (e) {
      if (!key) throw e;
      console.warn("Claude Code lỗi, chuyển sang khoá API:", e?.message || e);
    }
  }
  if (!key) throw new Error("Chưa có Claude: cài Claude Code và đăng nhập tài khoản Claude (xem ⚙ Cài đặt), hoặc nhập khoá API.");
  // khoá API: ảnh gửi dạng base64, bỏ trường path
  if (Array.isArray(user)) user = user.map((b) => (b.type === "image" ? { type: "image", source: b.source } : b));
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || `HTTP ${res.status}`;
    if (res.status === 401) throw new Error("Khoá API Claude không đúng hoặc đã bị thu hồi: " + msg);
    throw new Error("Claude báo lỗi: " + msg);
  }
  const raw = (body.content || []).map((c) => c.text || "").join("");
  try {
    return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
  } catch {
    throw new Error("Không đọc được gợi ý từ Claude, bấm thử lại");
  }
}

const COVER_SYSTEM = `Bạn thiết kế ảnh bìa video TikTok cho môi giới bất động sản Việt Nam.
Đọc lời thoại (và tiêu đề mở đầu nếu có), viết chữ cho ảnh bìa:
- "title": 1 câu ngắn gây tò mò, có đúng 1 cụm đặt trong *…* làm chữ khối lớn (2–4 từ). Phần trước *…* là dòng chữ ký nhỏ (1–4 từ), phần sau (nếu có) là dòng nhỏ dưới. Ví dụ: "Môi giới BĐS *bị phạt rất nhiều* nếu như..." · "Metro có làm *tăng giá* bất động sản?"
- "points": 0–2 ý chính, mỗi ý tối đa 40 ký tự, ưu tiên dữ kiện cụ thể có trong lời thoại.
- "style": 1 trong "city","bigyellow","redbold","sea","marble","luxgold","neonsea","orangegold" (redbold: vấn đề/cảnh báo · luxgold: giá trị/đẳng cấp · marble: tên dự án · city: vị trí · sea: biển/cảnh quan · orangegold: pháp lý/chính sách · neonsea: kết nối · bigyellow: từ khoá ngắn).
- "sec": giây (số) trong video có khung hình đẹp nhất để làm nền: người nói nhìn thẳng, đang cười hoặc biểu cảm rõ — thường là lúc chào/kết bài; nếu không chắc chọn đoạn mở đầu.
Quy tắc: CHỈ dùng thông tin có trong lời thoại; không bịa số liệu; không viết cam kết lợi nhuận, "số 1", "duy nhất"; con số chỉ áp cho một nhóm (vd chỉ áp cho tổ chức) thì không đưa lên bìa như áp cho tất cả. Tiếng Việt có dấu.
Chỉ trả về JSON: {"title":string,"points":string[],"style":string,"sec":number}`;

/** Claude đọc lời thoại -> chữ cho ảnh bìa */
export async function suggestCover({ captions, hookText = "", durationSec }) {
  const sentences = sentencesFromCaptions(captions);
  if (!sentences.length) throw new Error("Video chưa có phụ đề để làm ảnh bìa");
  const transcript = sentences.map((s) => `[${s.start.toFixed(1)}–${s.end.toFixed(1)}] ${s.text}`).join("\n");
  const r = await askClaudeJson(
    COVER_SYSTEM,
    `Tổng thời lượng: ${durationSec.toFixed(1)} giây\nTiêu đề mở đầu: ${hookText || "(không có)"}\n\nLời thoại:\n${transcript}`,
    800,
  );
  const OLD_TO_NEW = { red: "redbold", neon: "neonsea", gold: "luxgold" };
  const style = OLD_TO_NEW[r?.style] ?? r?.style;
  return {
    title: String(r?.title || hookText || "").slice(0, 120),
    points: (Array.isArray(r?.points) ? r.points : []).map((p) => String(p).slice(0, 48)).slice(0, 2),
    style: TEMPLATE_IDS.includes(style) ? style : "luxgold",
    sec: Math.min(Math.max(0, Number(r?.sec) || 1), Math.max(0, durationSec - 0.5)),
  };
}

/** Gọi Claude để gợi ý chữ nhấn từ phụ đề. Chỉ gửi CHỮ phụ đề + thông tin dự án, không gửi video. */
export async function suggestCallouts({ captions, info, hookSec = 0, durationSec }) {
  const sentences = sentencesFromCaptions(captions);
  if (!sentences.length) throw new Error("Video chưa có phụ đề để gợi ý");

  const max = Math.max(2, Math.min(9, Math.round(durationSec / 8)));
  const min = Math.min(max, durationSec > 30 ? 3 : 2);
  const system = SYSTEM.replace("{HOOK_END}", String(Math.ceil(hookSec + 0.5)))
    .replace("{MIN}", String(min))
    .replace("{MAX}", String(max));
  const infoText = Object.entries(info || {})
    .filter(([, v]) => String(v || "").trim())
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n");
  const transcript = sentences.map((s) => `[${s.start.toFixed(1)}–${s.end.toFixed(1)}] ${s.text}`).join("\n");

  const parsed = await askClaudeJson(
    system,
    `Tổng thời lượng: ${durationSec.toFixed(1)} giây\n\nThông tin dự án:\n${infoText || "(không có)"}\n\nLời thoại:\n${transcript}`,
  );

  // làm sạch + bỏ đoạn chồng nhau / đè tiêu đề mở đầu; lỡ trả kiểu cũ thì đổi sang mẫu chữ ký tương ứng
  const OLD_TO_NEW = { red: "redbold", neon: "neonsea", gold: "luxgold", type: "marble", banner: "redbold", pop: "bigyellow", outline: "luxgold", editorial: "marble", stamp: "orangegold" };
  const list = cleanCallouts(
    (parsed.callouts || []).map((c) => ({ ...c, style: OLD_TO_NEW[c?.style] ?? c?.style })),
    durationSec,
  )
    .filter((c) => c.main && c.at >= hookSec)
    .sort((a, b) => a.at - b.at);
  const out = [];
  for (const c of list) {
    const prev = out[out.length - 1];
    if (prev && c.at < prev.at + prev.sec + 0.5) continue;
    out.push(c);
  }
  return out;
}
