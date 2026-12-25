# Mistakes to avoid

- `tabular-nums` on the whole page makes commas and spaces look too wide in Schibsted Grotesk. Use it only on number columns.
- A `.sr-only` element inside a styled group can get a real width and make the page scroll sideways. Exclude it: `legend:not(.sr-only)`.
- `least(null, date)` in Postgres returns the date, not null. Handle missing air dates explicitly.
- Test data with fixed dates goes stale. Build it relative to today.
- "Try again" is only safe on calls the server can recognise as a repeat (marks carry a batch id). "Undo last" is not: repeating it after a lost answer removes an older viewing.
- Bulk marking old series must not default to air dates: it fills the calendar and streaks with days that never happened.
