import s from "./Board.module.css";

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

export function EmptySlot({ label, active }: { label?: string; active?: boolean }) {
  return <div className={cx(s.slotEmpty, active && s.active)}>{label}</div>;
}
