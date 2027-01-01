/** What the prediction page says about a call and how it went. */
import { lostPodium } from './laps';
import { pickOutcome } from '../utils/podium-score';

const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** How far the visitor and the model agree. */
export function agreement(you, model, names) {
  const both = you.filter((code) => model.includes(code));
  const exact = both.filter((code) => pickOutcome(code, you.indexOf(code), model) === 'exact');
  if (!both.length) return 'You don’t agree on anyone.';
  if (exact.length === 3) return 'You agree on all three.';
  if (!exact.length) return `You both have ${list(both.map((c) => names[c]))}, on different steps.`;
  return `You agree on ${list(exact.map((c) => names[c]))}${both.length > exact.length ? `, and both have ${list(both.filter((c) => !exact.includes(c)).map((c) => names[c]))} somewhere` : ''}.`;
}

/** Who won, in a few words, and what simply copying qualifying would have done. */
export function verdict({ you, model, quali }) {
  const title = you > model ? 'You beat the model' : you === model ? (you ? 'Level with the model' : 'Nobody saw that coming') : 'The model beat you';
  const top = Math.max(you, model);
  const points = quali === 1 ? '1 point' : `${quali} points`;
  if (quali > top) return { title, more: `Copying the qualifying order would have beaten ${you === model && !you ? 'both of you' : 'you both'}, with ${points}.` };
  if (quali === top && top) return { title, more: `Copying the qualifying order would have done just as well, with ${points}.` };
  return { title, more: quali ? `Copying the qualifying order would have scored ${points}.` : 'Copying the qualifying order would have scored nothing.' };
}

/** Who's ahead, over all the races called so far. */
export function lead({ you, model }) {
  if (you === model) return 'Level with the model';
  return you > model ? `You lead the model by ${you - model}` : `The model leads you by ${model - you}`;
}

/** Why the result isn't what it was at the flag, or ''. */
export function afterwards(race, atFlag, official, names) {
  return lostPodium(race, atFlag, official)
    .map(({ code, disqualified }) => (disqualified ? `${names[code]} was on the podium, but was disqualified afterwards.` : `${names[code]} crossed the line on the podium, but a penalty took it away.`)).join(' ');
}
