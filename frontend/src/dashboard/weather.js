/** The forecast for a session, from Open-Meteo (free for non-commercial use, no key). Only the circuit's location is sent. */
const URL_BASE = 'https://api.open-meteo.com/v1/forecast';

/** {temp, rain} at the hour a session starts, or null if the forecast doesn't reach that far. */
export function forecastAt(data, start) {
  const hour = `${new Date(start).toISOString().slice(0, 13)}:00`;
  const i = data?.hourly?.time?.indexOf(hour) ?? -1;
  if (i < 0 || data.hourly.temperature_2m[i] == null) return null;
  return { temp: Math.round(data.hourly.temperature_2m[i]), rain: data.hourly.precipitation_probability[i] ?? null };
}

export async function loadForecast({ lat, lon }, start) {
  const day = new Date(start).toISOString().slice(0, 10);
  const query = new URLSearchParams({
    latitude: lat, longitude: lon, hourly: 'temperature_2m,precipitation_probability', timezone: 'UTC', start_date: day, end_date: day,
  });
  const res = await fetch(`${URL_BASE}?${query}`);
  if (!res.ok) throw new Error(`${res.status} from Open-Meteo`);
  return forecastAt(await res.json(), start);
}
