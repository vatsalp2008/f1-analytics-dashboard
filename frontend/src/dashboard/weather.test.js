import { forecastAt, loadForecast } from './weather';

const data = { hourly: { time: ['2027-03-14T14:00', '2027-03-14T15:00'], temperature_2m: [21.4, 22.6], precipitation_probability: [0, 15] } };
const start = Date.parse('2027-03-14T15:00:00Z');

test('forecastAt: the hour the session starts', () => {
  expect(forecastAt(data, start)).toEqual({ temp: 23, rain: 15 });
  expect(forecastAt(data, start + 30 * 60000)).toEqual({ temp: 23, rain: 15 });
  expect(forecastAt(data, start + 86400000)).toBeNull(); // further than the forecast goes
  expect(forecastAt({ hourly: { ...data.hourly, temperature_2m: [null, null] } }, start)).toBeNull();
});

test('loadForecast sends where the circuit is and nothing else', async () => {
  const fetch = vi.fn(async () => ({ ok: true, json: async () => data }));
  vi.stubGlobal('fetch', fetch);
  await expect(loadForecast({ lat: 26.03, lon: 50.51 }, start)).resolves.toEqual({ temp: 23, rain: 15 });
  const { searchParams } = new URL(fetch.mock.calls[0][0]);
  expect(Object.fromEntries(searchParams)).toEqual({ latitude: '26.03', longitude: '50.51', hourly: 'temperature_2m,precipitation_probability', timezone: 'UTC', start_date: '2027-03-14', end_date: '2027-03-14' });
  vi.unstubAllGlobals();
});
