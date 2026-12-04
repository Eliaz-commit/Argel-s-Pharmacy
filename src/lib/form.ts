// Shapes shared by Server Actions and the client forms that call them. Safe to import in client code.
/** What a form action returns when it does not redirect: plain errors, and the typed values to put back. */
export type FormState = {
    errors?: string[];
    warnings?: string[];
    values?: Record<string, string>;
    /** Changes on every reply, so a form can re-mount (e.g. to clear a PIN). */
    n?: number;
} | null;
export type FormAction = (prev: FormState, data: FormData) => Promise<FormState>;
/** A page's query string (Next.js passes it as a promise). */
export type Search = Promise<Record<string, string | string[] | undefined>>;
export const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
/** Only same-site paths, so a sign-in link cannot send staff to another site. */
// Browsers read "/\host" like "//host", so a backslash after the first slash is refused too.
export const safeNext = (target: string) => (/^\/(?![/\\])/.test(target) ? target : "/");
