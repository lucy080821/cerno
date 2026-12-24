"use client";

import { useEffect, useRef } from "react";
import { CARD_W, HEAD_H, joinSql, layoutTables, linkPath, RELATIONS, ROW_H, TABLE_NOTES } from "@/lib/admin/relations";
import type { SqlTable } from "@/lib/admin/sql";
import { Icon } from "./icons";
import q from "./sql.module.css";

/** Cột trái: mỗi bảng một mục, mở ra thấy ý nghĩa và các đường nối; bấm một đường nối thì mở sẵn câu JOIN. */
export function RelationList({ tables, active, onPick, onOpen }: { tables: SqlTable[]; active: string | null; onPick: (name: string | null) => void; onOpen: (name: string, sql: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector("[aria-expanded=true]")?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div ref={box}>
      {tables.map((t) => {
        const on = t.name === active;
        const links = RELATIONS.filter((r) => r.from === t.name || r.to === t.name);
        return (
          <div key={t.name} className={q.rel}>
            <button type="button" className={`${q.relHead} ${on ? q.relOn : ""}`} aria-expanded={on} onClick={() => onPick(on ? null : t.name)}>
              <Icon name="table" /><b data-i18n-skip>{t.name}</b><small>{links.length ? `${links.length} đường nối` : "Đứng riêng"}</small>
            </button>
            {on ? (
              <div className={q.relBody}>
                {TABLE_NOTES[t.name] ? <p>{TABLE_NOTES[t.name]}</p> : null}
                {links.map((r) => {
                  const other = r.from === t.name ? r.to : r.from;
                  return (
                    <button key={`${r.from}.${r.column}`} type="button" title="Mở câu JOIN trong tab mới" onClick={() => onOpen(`${r.from} + ${r.to}`, joinSql(r))}>
                      <span data-i18n-skip>{other}<code>{r.from}.{r.column} = {r.to}.id</code></span><Icon name="plus" />
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** Sơ đồ quan hệ. Chưa chọn bảng: hiện mọi đường nối mờ. Chọn một bảng: chỉ sáng bảng đó và các bảng nối trực tiếp. */
export function RelationMap({ tables, active, onPick }: { tables: SqlTable[]; active: string | null; onPick: (name: string | null) => void }) {
  const { cards, width, height } = layoutTables(tables);
  const linked = (r: (typeof RELATIONS)[number]) => r.from === active || r.to === active;
  const near = new Set(active ? [active, ...RELATIONS.filter(linked).flatMap((r) => [r.from, r.to])] : cards.map((c) => c.name));
  // Đường đang chọn vẽ sau cùng để nằm trên các đường mờ.
  const links = [...RELATIONS].sort((a, b) => Number(linked(a)) - Number(linked(b)));
  return (
    <div className={q.map} onClick={() => onPick(null)}>
      <p className={q.mapHint}>
        <span><Icon name="key" />Khoá chính</span><span><Icon name="link" />Nối tới bảng khác</span>
        <span>Bấm vào một bảng để xem nó nối với bảng nào.</span>
      </p>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ minWidth: width * 0.8, minHeight: height * 0.8 }} role="group" aria-label="Sơ đồ quan hệ giữa các bảng">
        {links.map((r) => {
          const d = linkPath(cards, r);
          return d ? <path key={`${r.from}.${r.column}`} d={d} className={`${q.link} ${active ? (linked(r) ? q.linkOn : q.linkOff) : ""}`} /> : null;
        })}
        {cards.map((c) => (
          <g key={c.name} transform={`translate(${c.x} ${c.y})`} className={`${q.card} ${c.name === active ? q.cardOn : ""} ${near.has(c.name) ? "" : q.cardOff}`} role="button" tabIndex={0} aria-label={c.name} aria-pressed={c.name === active}
            onClick={(e) => { e.stopPropagation(); onPick(c.name === active ? null : c.name); }}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(c.name === active ? null : c.name); } }}>
            <title>{TABLE_NOTES[c.name] ?? c.name}</title>
            <rect className={q.cardBox} width={CARD_W} height={c.h} rx="10" />
            <text className={q.cardName} x="13" y={HEAD_H / 2 + 5} data-i18n-skip>{c.name}</text>
            <text className={q.cardMore} x={CARD_W - 12} y={HEAD_H / 2 + 5} textAnchor="end">{`${c.total} cột`}</text>
            <line className={q.cardLine} x1="0" x2={CARD_W} y1={HEAD_H} y2={HEAD_H} />
            {c.keys.map((k, i) => {
              const y = HEAD_H + (i + 0.5) * ROW_H;
              const lit = active && !k.pk && RELATIONS.some((r) => linked(r) && r.from === c.name && r.column === k.name);
              return (
                <g key={k.name} className={lit ? q.keyOn : q.key}>
                  <g transform={`translate(11 ${y - 7}) scale(0.9)`} className={k.pk ? q.pk : ""}><Icon name={k.pk ? "key" : "link"} /></g>
                  <text x="32" y={y + 4} data-i18n-skip>{k.name}</text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}
