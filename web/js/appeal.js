// Writes the appeal from templates: no language model, so it costs nothing to run
// and says only what the shelter entered and the numbers above.

const AGE = (m) => (m < 12 ? `${m} month${m === 1 ? '' : 's'}` : `${Math.floor(m / 12)} year${m >= 24 ? 's' : ''}`);

export function appealText(profile, summary, goal) {
  const name = (profile.Name || '').trim() || (Number(profile.Type) === 2 ? 'This cat' : 'This dog');
  const kind = Number(profile.Type) === 2 ? 'cat' : 'dog';
  const age = AGE(Math.max(0, Math.round(Number(profile.Age) || 0)));
  const weeks = Math.max(1, Math.round(summary.expectedDays / 7));
  const pct = Math.round(summary.longStay * 100);
  const items = goal.lines.map((l) => `• ${l.label}: RM ${l.amount}`).join('\n');
  const parts = [
    `${name} is a ${kind}, ${age} old, waiting for a home.`,
    `Pets with a listing like this one usually wait about ${weeks} week${weeks === 1 ? '' : 's'}` +
      (pct >= 30 ? `, and ${pct}% of them are still waiting after 100 days.` : '.'),
    `Your gift covers that wait:\n${items}\nTotal: RM ${goal.total}.`,
    'Every ringgit goes to the shelter, and each gift shows in the public ledger on this page.',
  ];
  return parts.join('\n\n');
}
