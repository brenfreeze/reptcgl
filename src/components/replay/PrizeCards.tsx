import s from "./Board.module.css";

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

export function PrizeCards({ left }: { left: number }) {
  return (
    <div className={s.prizes} aria-label={`${left} Prize cards left`}>
      {Array.from({ length: 6 }, (_, i) => (
        <i key={i} className={cx(s.prize, i >= left && s.prizeTaken)} />
      ))}
    </div>
  );
}
