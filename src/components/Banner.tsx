import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
const tones = {
    danger: { box: "border-danger/30 bg-danger-soft text-danger", Icon: CircleAlert },
    warn: { box: "border-warn/30 bg-warn-soft text-warn", Icon: TriangleAlert },
    info: { box: "border-brand/25 bg-brand-soft text-brand-hover", Icon: Info },
    ok: { box: "border-mint/30 bg-mint-soft text-mint-ink", Icon: CircleCheck },
};
/** A message strip. Errors and warnings are announced to screen readers at once. */
export function Banner({ tone = "danger", messages, children, className = "" }: {
    tone?: keyof typeof tones;
    messages?: string[];
    children?: React.ReactNode;
    className?: string;
}) {
    if (!children && !messages?.length)
        return null;
    const { box, Icon } = tones[tone];
    return (<div role={tone === "danger" || tone === "warn" ? "alert" : "status"} className={`flex gap-3 rounded-xl border px-4 py-3 font-medium ${box} ${className}`}>
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0"/>
      <div className="min-w-0 space-y-1">
        {messages?.map((m) => <p key={m}>{m}</p>)}
        {children}
      </div>
    </div>);
}
