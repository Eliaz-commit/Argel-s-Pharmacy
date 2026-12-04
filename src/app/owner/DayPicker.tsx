"use client";
import { inputClass } from "@/components/styles";
/** Pick a day; the page reloads for it (a plain GET, so the offline copy of each day is kept). */
export function DayPicker({ day, max }: {
    day: string;
    max: string;
}) {
    return (<form className="min-w-0 flex-1">
      <input type="date" name="date" defaultValue={day} max={max} aria-label="Pick a day" className={`${inputClass} text-center`} onChange={(e) => e.currentTarget.value && e.currentTarget.form?.submit()}/>
    </form>);
}
