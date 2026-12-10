/* ---------- แผนภาพประกอบ (SVG) ---------- */
const FIGS = {};

/* 1) ส่วนประกอบของโครโมโซม */
FIGS.chrom = `
<svg viewBox="0 0 640 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="ส่วนประกอบของโครโมโซม">
  <defs>
    <linearGradient id="chA" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#93c5fd"/><stop offset="1" stop-color="#3b82f6"/>
    </linearGradient>
    <linearGradient id="chB" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#67e8f9"/><stop offset="1" stop-color="#0ea5e9"/>
    </linearGradient>
  </defs>
  <rect x="272" y="45" width="44" height="210" rx="19" fill="url(#chA)"/>
  <rect x="324" y="45" width="44" height="210" rx="19" fill="url(#chB)"/>
  <rect x="272" y="45" width="44" height="9" rx="4.5" fill="#1d4ed8"/>
  <rect x="324" y="45" width="44" height="9" rx="4.5" fill="#0369a1"/>
  <rect x="272" y="246" width="44" height="9" rx="4.5" fill="#1d4ed8"/>
  <rect x="324" y="246" width="44" height="9" rx="4.5" fill="#0369a1"/>
  <ellipse cx="320" cy="150" rx="52" ry="13" fill="#0f172a"/>

  <line x1="272" y1="52" x2="136" y2="52" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="120" cy="52" r="14" fill="#0f172a"/>
  <text x="120" y="57" font-size="14" font-weight="700" fill="#fff" text-anchor="middle" font-family="Kanit,Sarabun,sans-serif">2</text>
  <text x="100" y="57" font-size="15" fill="#0f172a" text-anchor="end" font-family="Sarabun,sans-serif">เทโลเมียร์</text>

  <line x1="272" y1="110" x2="136" y2="110" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="120" cy="110" r="14" fill="#0f172a"/>
  <text x="120" y="115" font-size="14" font-weight="700" fill="#fff" text-anchor="middle" font-family="Kanit,Sarabun,sans-serif">3</text>
  <text x="100" y="115" font-size="15" fill="#0f172a" text-anchor="end" font-family="Sarabun,sans-serif">แขนสั้น p</text>

  <line x1="272" y1="215" x2="136" y2="215" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="120" cy="215" r="14" fill="#0f172a"/>
  <text x="120" y="220" font-size="14" font-weight="700" fill="#fff" text-anchor="middle" font-family="Kanit,Sarabun,sans-serif">4</text>
  <text x="100" y="220" font-size="15" fill="#0f172a" text-anchor="end" font-family="Sarabun,sans-serif">แขนยาว q</text>

  <line x1="368" y1="80" x2="452" y2="80" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="470" cy="80" r="14" fill="#0f172a"/>
  <text x="470" y="85" font-size="14" font-weight="700" fill="#fff" text-anchor="middle" font-family="Kanit,Sarabun,sans-serif">5</text>
  <text x="490" y="86" font-size="15" fill="#0f172a" font-family="Sarabun,sans-serif">โครมาทิด</text>

  <line x1="374" y1="150" x2="452" y2="150" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="470" cy="150" r="14" fill="#0f172a"/>
  <text x="470" y="155" font-size="14" font-weight="700" fill="#fff" text-anchor="middle" font-family="Kanit,Sarabun,sans-serif">1</text>
  <text x="490" y="156" font-size="15" fill="#0f172a" font-family="Sarabun,sans-serif">เซนโทรเมียร์</text>
</svg>`;

/* 2) คาริโอไทป์ (เรียงคู่ 1-22 + XY) */
FIGS.karyo = (() => {
  const cols = 6, cw = 92, chh = 70, x0 = 14, y0 = 16;
  let cells = "";
  for (let i = 1; i <= 23; i++) {
    const col = (i - 1) % cols, row = Math.floor((i - 1) / cols);
    const cx = x0 + col * cw, cy = y0 + row * chh;
    const h = Math.max(16, 50 - (i - 1) * 1.5);
    const bw = 12, gap = 5, midX = cx + cw / 2;
    const isFive = i === 5;
    if (isFive) {
      cells += `<rect x="${cx + 3}" y="${cy + 1}" width="${cw - 6}" height="${chh - 6}" rx="8" fill="#fef2f2" stroke="#dc2626" stroke-width="2"/>`;
    }
    const hRight = isFive ? h - 12 : h;
    cells += `<rect x="${midX - gap / 2 - bw}" y="${cy + (chh - 16 - h) / 2 + 6}" width="${bw}" height="${h}" rx="${bw / 2}" fill="${isFive ? '#fca5a5' : '#93c5fd'}" stroke="${isFive ? '#b91c1c' : '#3b82f6'}" stroke-width="1"/>`;
    cells += `<rect x="${midX + gap / 2}" y="${cy + (chh - 16 - hRight) / 2 + 6}" width="${bw}" height="${hRight}" rx="${bw / 2}" fill="${isFive ? '#fca5a5' : '#7dd3fc'}" stroke="${isFive ? '#b91c1c' : '#0284c7'}" stroke-width="1"/>`;
    cells += `<text x="${midX}" y="${cy + chh - 6}" font-size="11" fill="${isFive ? '#b91c1c' : '#64748b'}" text-anchor="middle" font-family="Sarabun,sans-serif" font-weight="${isFive ? 700 : 400}">${i === 23 ? 'XY' : i}</text>`;
    if (isFive) {
      cells += `<text x="${cx + cw - 6}" y="${cy + 16}" font-size="11" fill="#b91c1c" text-anchor="end" font-family="Sarabun,sans-serif" font-weight="700">5p−</text>`;
    }
  }
  return `<svg viewBox="0 0 600 310" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="คาริโอไทป์มนุษย์ เรียงคู่ 1 ถึง 22 และ XY">
  ${cells}
  <text x="14" y="303" font-size="11" fill="#64748b" font-family="Sarabun,sans-serif">คู่ที่ 1 ใหญ่สุด → คู่ที่ 22 เล็กสุด แล้วปิดท้ายด้วยคู่เพศ (XY = ชาย / XX = หญิง)</text>
</svg>`;
})();

/* 3) การแปลรหัสที่ไรโบโซม */
FIGS.transl = `
<svg viewBox="0 0 640 300" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="การแปลรหัสที่ไรโบโซม">
  <ellipse cx="225" cy="150" rx="118" ry="60" fill="#c7d2fe" opacity=".7"/>
  <ellipse cx="225" cy="196" rx="124" ry="26" fill="#a5b4fc" opacity=".9"/>

  <rect x="90" y="218" width="510" height="30" rx="9" fill="#f8fafc" stroke="#cbd5e1"/>
  <rect x="100" y="222" width="104" height="22" rx="5" fill="#e0f2fe"/>
  <rect x="210" y="222" width="104" height="22" rx="5" fill="#e0f2fe"/>
  <rect x="320" y="222" width="104" height="22" rx="5" fill="#e0f2fe"/>
  <rect x="430" y="222" width="104" height="22" rx="5" fill="#fee2e2" stroke="#fca5a5"/>
  <text x="152" y="239" font-size="16" fill="#0f172a" text-anchor="middle" letter-spacing="4" font-family="ui-monospace,Menlo,monospace">AUG</text>
  <text x="262" y="239" font-size="16" fill="#0f172a" text-anchor="middle" letter-spacing="4" font-family="ui-monospace,Menlo,monospace">UAC</text>
  <text x="372" y="239" font-size="16" fill="#0f172a" text-anchor="middle" letter-spacing="4" font-family="ui-monospace,Menlo,monospace">GGC</text>
  <text x="482" y="239" font-size="16" fill="#b91c1c" text-anchor="middle" letter-spacing="4" font-family="ui-monospace,Menlo,monospace">UAA</text>

  <rect x="88" y="190" width="52" height="20" rx="6" fill="#fff" stroke="#64748b"/>
  <text x="114" y="204" font-size="12" fill="#0f172a" text-anchor="middle" letter-spacing="2" font-family="ui-monospace,Menlo,monospace">UAC</text>
  <line x1="114" y1="190" x2="114" y2="156" stroke="#475569" stroke-width="3"/>
  <circle cx="114" cy="136" r="20" fill="#fbbf24" stroke="#b45309" stroke-width="1.5"/>
  <text x="114" y="141" font-size="12" fill="#7c2d12" text-anchor="middle" font-family="Sarabun,sans-serif" font-weight="700">Met</text>

  <rect x="198" y="190" width="52" height="20" rx="6" fill="#fff" stroke="#64748b"/>
  <text x="224" y="204" font-size="12" fill="#0f172a" text-anchor="middle" letter-spacing="2" font-family="ui-monospace,Menlo,monospace">AUG</text>
  <line x1="224" y1="190" x2="224" y2="156" stroke="#475569" stroke-width="3"/>
  <circle cx="224" cy="136" r="20" fill="#34d399" stroke="#047857" stroke-width="1.5"/>
  <text x="224" y="141" font-size="12" fill="#064e3b" text-anchor="middle" font-family="Sarabun,sans-serif" font-weight="700">Tyr</text>

  <line x1="136" y1="130" x2="202" y2="130" stroke="#dc2626" stroke-width="2" stroke-dasharray="5 4"/>
  <text x="169" y="112" font-size="11" fill="#b91c1c" text-anchor="middle" font-family="Sarabun,sans-serif">พันธะเพปไทด์</text>

  <line x1="66" y1="190" x2="88" y2="196" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="52" cy="188" r="13" fill="#0f172a"/>
  <text x="52" y="193" font-size="13" font-weight="700" fill="#fff" text-anchor="middle" font-family="Kanit,Sarabun,sans-serif">2</text>
  <text x="52" y="158" font-size="12" fill="#0f172a" text-anchor="middle" font-family="Sarabun,sans-serif">tRNA</text>

  <line x1="352" y1="140" x2="416" y2="112" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="432" cy="107" r="13" fill="#0f172a"/>
  <text x="432" y="112" font-size="13" font-weight="700" fill="#fff" text-anchor="middle" font-family="Kanit,Sarabun,sans-serif">3</text>
  <text x="452" y="112" font-size="13" fill="#4338ca" font-family="Sarabun,sans-serif">ไรโบโซม</text>

  <line x1="169" y1="82" x2="169" y2="92" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="169" cy="72" r="13" fill="#0f172a"/>
  <text x="169" y="77" font-size="13" font-weight="700" fill="#fff" text-anchor="middle" font-family="Kanit,Sarabun,sans-serif">4</text>

  <line x1="66" y1="233" x2="84" y2="233" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>
  <circle cx="52" cy="233" r="13" fill="#0f172a"/>
  <text x="52" y="238" font-size="13" font-weight="700" fill="#fff" text-anchor="middle" font-family="Kanit,Sarabun,sans-serif">1</text>
  <text x="52" y="266" font-size="12" fill="#0f172a" text-anchor="middle" font-family="Sarabun,sans-serif">mRNA</text>

  <text x="600" y="290" font-size="11" fill="#64748b" text-anchor="end" font-family="Sarabun,sans-serif">สีแดง = รหัสหยุด (UAA) · tRNA จับโคดอนด้วยแอนติโคดอน</text>
</svg>`;

/* 4) รูปเทียบลำดับเบส ก่อน/หลังกลายพันธุ์ */
function seqFig(before, after, idx, note) {
  const b = before.replace(/\s+/g, "").split("");
  const a = after.replace(/\s+/g, "").split("");
  const bw = 26, gap = 8, labW = 74;
  let x = labW, xs = [];
  for (let i = 0; i < b.length; i++) {
    xs.push(x);
    x += bw + (i % 3 === 2 ? gap : 0);
  }
  const width = Math.max(x + 16, 340);
  const rowY = [34, 84];
  let out = `<svg viewBox="0 0 ${width} 132" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="เทียบลำดับเบสก่อนและหลังกลายพันธุ์">`;
  out += `<text x="8" y="${rowY[0] + 19}" font-size="12" fill="#64748b" font-family="Sarabun,sans-serif">เดิม</text>`;
  out += `<text x="8" y="${rowY[1] + 19}" font-size="12" fill="#64748b" font-family="Sarabun,sans-serif">กลายพันธุ์</text>`;
  const drawRow = (arr, y, hi) => {
    let s = "";
    arr.forEach((base, i) => {
      const changed = i === hi;
      const same = arr[i] !== b[i];
      const fill = changed || same ? "#fef3c7" : "#f8fafc";
      const stroke = changed || same ? "#f59e0b" : "#cbd5e1";
      s += `<rect x="${xs[i]}" y="${y}" width="${bw}" height="30" rx="5" fill="${fill}" stroke="${stroke}"/>`;
      s += `<text x="${xs[i] + bw / 2}" y="${y + 21}" font-size="15" fill="#0f172a" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">${base}</text>`;
    });
    return s;
  };
  out += drawRow(b, rowY[0], -1);
  out += drawRow(a, rowY[1], idx);
  out += `<text x="8" y="124" font-size="11" fill="#92400e" font-family="Sarabun,sans-serif">${note || ""}</text>`;
  out += `</svg>`;
  return out;
}

FIGS.seqSilent = seqFig("AUG UUU GGG UAA", "AUG UUC GGG UAA", 5, "ตำแหน่งที่ 6: U → C (UUU และ UUC ต่างเป็นฟีนิลอะลานีน)");
FIGS.seqMissense = seqFig("AUG UUU GGG UAA", "AUG UCU GGG UAA", 4, "ตำแหน่งที่ 5: U → C (UUU = Phe → UCU = Ser)");
FIGS.seqNonsense = seqFig("AUG UAC GGA UUU", "AUG UAC UGA UUU", 6, "ตำแหน่งที่ 7: G → U (GGA = Gly → UGA = หยุด)");
FIGS.seqInsert = seqFig("AUG UUU GGG UAA", "AUG AUU UGG GUA A", 3, "เพิ่ม A 1 ตัวหลัง AUG → กรอบอ่านเลื่อนทั้งสาย");
FIGS.seqDelete = seqFig("AUG UUU GGG UAA", "AUG UUG GGU AA", 3, "ขาด U 1 ตัวหลัง AUG → กรอบอ่านเลื่อนทั้งสาย");
