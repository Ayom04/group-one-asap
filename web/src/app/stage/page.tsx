// Recording stage for the demo video: staff screens on the left, the guest's
// phone on the right, a caption bar along the bottom. Driven by scripts/record-demo.ts.
export const metadata = { title: "Concierge — demo", robots: { index: false } };

export default function Stage() {
  return (
    <div className="flex h-dvh flex-col bg-ink">
      <div className="flex min-h-0 flex-1 gap-6 p-6">
        <iframe id="staff" title="Staff screen" src="/login" className="h-full min-w-0 flex-1 rounded-lg bg-paper" />
        <div className="flex w-[410px] shrink-0 flex-col items-center justify-center gap-3">
          <p className="text-sm font-medium text-paper/70">Guest&apos;s phone</p>
          <div className="h-[800px] max-h-full w-[390px] overflow-hidden rounded-[36px] border-[10px] border-ink bg-paper">
            <iframe id="guest" title="Guest phone" src="about:blank" className="h-full w-full" />
          </div>
        </div>
      </div>
      <div className="flex h-24 shrink-0 items-center gap-5 border-t border-paper/10 px-8">
        <span id="step" className="font-serif text-4xl text-accent-strong" />
        <p id="caption" className="font-serif text-3xl text-paper" />
      </div>
    </div>
  );
}
