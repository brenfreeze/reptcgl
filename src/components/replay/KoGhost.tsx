import s from "./Board.module.css";

const cx = (...a: (string | false | undefined)[]) => a.filter(Boolean).join(" ");

export function KoGhost({ name, active }: { name: string; active?: boolean }) {
  return (
    <div className={cx(s.koGhost, active && s.active)} data-testid="ko-ghost">
      <s>{name}</s>
      <b>Knocked out</b>
    </div>
  );
}
