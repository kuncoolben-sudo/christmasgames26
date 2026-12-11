/** The result of the round in words, under the arena: the same news the animation tells, for everyone in the room. */
export function BossCaption({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[2.5%] flex justify-center px-[3%]">
      <p
        role="status"
        data-testid="boss-caption"
        className="clay bg-white px-[1.6vw] py-[0.5vw] text-center font-display text-hud-md font-bold text-balance text-ink [--edge:var(--color-night-950)]"
      >
        {text}
      </p>
    </div>
  );
}
