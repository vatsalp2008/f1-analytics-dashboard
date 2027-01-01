/** The visitor's team and driver, kept on their device. Null until they've chosen both. */
import { TEAMS, teamById } from '../teams';
import { stored } from './stored';

export const CHOICE_KEY = 'garage-choice';

/** {team, driver} from what was stored, or null if it isn't a choice that can be made any more. */
export function parseChoice(raw) {
  try {
    const { team, driver } = JSON.parse(raw) ?? {};
    return teamById(team) && TEAMS.some((t) => t.drivers.includes(driver)) ? { team, driver } : null;
  } catch {
    return null;
  }
}

const choice = stored(CHOICE_KEY, parseChoice);
export const readChoice = choice.read;
export const setChoice = choice.write;
export const useChoice = choice.use;
