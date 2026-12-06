// Soát độ đa dạng mẫu khung chữ trong 1 video (104 mẫu, 23 bố cục).
// Dùng: node cloud/check-variety.mjs <props.json | job.json> [--seed=<số>]
// Đọc mọi mảng "callouts" trong file, in bảng mẫu đã dùng, lỗi vi phạm và gợi ý mẫu thay thế CÙNG NHÓM chưa dùng.
// Thoát mã 1 nếu vi phạm quy tắc (để Claude sửa trước khi dựng).
import fs from "node:fs";
import { TEMPLATE_CATALOG, LAYOUT_IDS } from "../lib/template-catalog.mjs";

// Các mẫu Claude đã dùng quen tay trong video mẫu (cloud/example) — hạn chế để video không na ná nhau.
export const QUEN_TAY = [
  "question", "headline", "warning", "pillorange", "pearl", "minimal", "marble", "magazine", "luxgold",
  "goldserif", "goldnumber", "framewhite", "framegold", "flipwhite", "emerald", "duoyellow", "cornermint",
  "cardmsg", "bronze", "blueglow", "bigyellow", "bignumber",
];

const file = process.argv[2];
if (!file) { console.error("Dùng: node cloud/check-variety.mjs <props.json|job.json> [--seed=N]"); process.exit(2); }
const seedArg = process.argv.find((a) => a.startsWith("--seed="));
let seed = seedArg ? +seedArg.slice(7) : Date.now() % 100000;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const callouts = [];
(function walk(o) {
  if (Array.isArray(o)) return o.forEach(walk);
  if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) {
    if (k === "callouts" && Array.isArray(v)) callouts.push(...v); else walk(v);
  }
})(JSON.parse(fs.readFileSync(file, "utf8")));
if (!callouts.length) { console.error("Không thấy mảng callouts trong file."); process.exit(2); }

const byId = Object.fromEntries(TEMPLATE_CATALOG.map((t) => [t.id, t]));
const n = callouts.length;
const styles = callouts.map((c) => c.style);
const count = {}; styles.forEach((s) => (count[s] = (count[s] || 0) + 1));
const distinct = Object.keys(count).length;
const groups = new Set(styles.map((s) => byId[s]?.group).filter(Boolean));
const layouts = new Set(callouts.map((c) => c.layout || byId[c.style]?.layout).filter(Boolean));
const quen = styles.filter((s) => QUEN_TAY.includes(s)).length;

const errs = [];
const unknown = styles.filter((s) => !byId[s]);
if (unknown.length) errs.push(`Mẫu không tồn tại: ${[...new Set(unknown)].join(", ")}`);
callouts.forEach((c) => { if (c.layout && !LAYOUT_IDS.includes(c.layout)) errs.push(`Bố cục không tồn tại: ${c.layout}`); });
const maxRepeat = n >= 16 ? 2 : 1;
for (const [s, k] of Object.entries(count)) if (k > maxRepeat) errs.push(`"${s}" dùng ${k} lần (tối đa ${maxRepeat})`);
for (let i = 1; i < n; i++) if (styles[i] === styles[i - 1]) errs.push(`Khung ${i} và ${i + 1} liền nhau cùng mẫu "${styles[i]}"`);
const needGroups = Math.min(n >= 8 ? 4 : 3, n);
if (groups.size < needGroups) errs.push(`Chỉ ${groups.size} nhóm mẫu (cần ≥ ${needGroups})`);
const needLayouts = Math.min(n >= 8 ? 4 : 3, n);
if (layouts.size < needLayouts) errs.push(`Chỉ ${layouts.size} kiểu bố cục (cần ≥ ${needLayouts})`);
if (quen > Math.ceil(n / 3)) errs.push(`${quen}/${n} khung dùng mẫu "quen tay" (tối đa ${Math.ceil(n / 3)}) — đổi sang mẫu khác cùng nhóm`);

console.log(`Khung chữ: ${n} · mẫu khác nhau: ${distinct} · nhóm: ${groups.size} · bố cục: ${layouts.size} · mẫu quen tay: ${quen}`);
callouts.forEach((c, i) => {
  const t = byId[c.style];
  console.log(`${String(i + 1).padStart(2)}. ${String(c.at ?? "").padStart(6)}s  ${(c.style || "?").padEnd(14)} ${(c.layout || t?.layout || "").padEnd(9)} [${t?.group || "?"}] ${QUEN_TAY.includes(c.style) ? "(quen tay)" : ""}  ${[c.top, c.main].filter(Boolean).join(" / ")}`);
});

// gợi ý: mỗi khung quen tay / lặp → 3 mẫu cùng nhóm chưa dùng, không quen tay
const used = new Set(styles);
const sugg = [];
callouts.forEach((c, i) => {
  const t = byId[c.style]; if (!t) return;
  if (!(QUEN_TAY.includes(c.style) || count[c.style] > 1)) return;
  const pool = TEMPLATE_CATALOG.filter((x) => x.group === t.group && !used.has(x.id) && !QUEN_TAY.includes(x.id));
  pool.sort(() => rand() - 0.5);
  if (pool.length) sugg.push(`  khung ${i + 1} (${c.style}) → ${pool.slice(0, 3).map((x) => `${x.id} [${x.use}]`).join(" · ")}`);
});
if (sugg.length) console.log("\nGợi ý đổi (cùng nhóm, chưa dùng — mở cloud/catalog/ xem mặt mẫu trước khi chọn):\n" + sugg.join("\n"));

if (errs.length) { console.log("\nCHƯA ĐẠT:\n- " + errs.join("\n- ")); process.exit(1); }
console.log("\nĐẠT độ đa dạng.");
