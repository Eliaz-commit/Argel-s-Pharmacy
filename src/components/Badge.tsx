const tones = {
    expired: "bg-danger-soft text-danger",
    expiring: "bg-warn-soft text-warn",
    low: "bg-warn-soft text-warn",
    rx: "bg-rx-soft text-rx",
    ok: "bg-mint-soft text-mint-ink",
    neutral: "bg-sunken text-body",
};
export type Tone = keyof typeof tones;
export function Badge({ tone, children }: {
    tone: Tone;
    children: React.ReactNode;
}) {
    return (<span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold ${tones[tone]}`}>
      {children}
    </span>);
}
