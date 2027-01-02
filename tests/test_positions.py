"""Offline tests for utils/positions.py: from OpenF1's position feed to how far every car had driven.

Everything is checked against an invented circuit, where the truth is known exactly.
"""
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest
from scipy.signal import savgol_filter

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from invented_race import BOX, LANE, LIMIT, PITS, POLE, STOPPED, TRACK, Drive, beside, lose  # noqa: E402
from utils import positions as p  # noqa: E402

LENGTH = TRACK.length
TIMES = np.arange(-10, 600, 1 / p.FINE_HZ)
STOPPER = Drive(POLE, 1.0, 6, [3])  # six laps with a stop at the end of the third
STEPS = np.linspace(0, 1, 201)
RHYTHM = (lambda t: np.interp(np.linspace(*t[[0, -1]], 201), t, STEPS))(STOPPER.when(1 + STEPS))  # how far round at each moment of a lap
LAP = float(np.subtract(*STOPPER.when(np.array([2, 1]))))
KNOWN_LANE = p.Lane(PITS, *LANE, list(LIMIT))


def seen_by_the_feed(car: Drive, start: float = -15, end: float = 600) -> np.ndarray:
    """[n, 4] samples of a car, about four a second, to the nearest 10 cm."""
    t = np.arange(start, end, 0.26)
    return np.column_stack([t, np.round(car.place(t), 1)])


def stopper() -> p.Car:
    """That car as read from the feed."""
    car = p.Car.read(TRACK, KNOWN_LANE, seen_by_the_feed(STOPPER), TIMES)
    p.count_laps(car, TIMES, [0.0, *STOPPER.when(np.arange(1, 7))], LAP)
    return car


def on_the_track(laps: np.ndarray, times: np.ndarray = TIMES) -> p.Car:
    """A car known to be this far round at each time, and never in the pits."""
    yes = np.ones(len(times), dtype=bool)
    return p.Car(np.column_stack([times, laps, 0 * laps]), np.array(laps, dtype=float), ~yes, yes.copy(), yes.copy())


# ─── roads ────────────────────────────────────────────────────────────────────

@pytest.mark.parametrize("road", [TRACK, PITS], ids=["track", "pit lane"])
def test_a_place_beside_a_road_is_measured_along_and_across_it(road):
    shares = np.linspace(0.01, 0.99, 500)
    along, away = road.find(beside(road, shares, 3.0))
    assert along == pytest.approx(shares, abs=0.5 / road.length * 2)
    assert away == pytest.approx(3.0, abs=0.1)


def test_the_track_comes_out_exact_from_laps_that_cut_the_corners():
    """Smoothing laps over time rounds the corners off. The samples themselves lie on the road."""
    cut = p.Road(savgol_filter(TRACK.points, 19, 1, axis=0, mode="wrap"))
    assert TRACK.find(cut.points)[1].max() > 5
    samples = np.round(TRACK.at(np.random.default_rng(1).uniform(0, 1, 40_000)), 1)
    exact = p.refine(cut, samples)
    assert TRACK.find(exact.points)[1].max() < 0.15
    assert exact.length == pytest.approx(LENGTH, rel=1e-3)


def test_a_car_is_followed_through_laps_and_pit_stops():
    a = seen_by_the_feed(STOPPER)
    laps, in_lane, away = p.follow(TRACK, KNOWN_LANE, a)
    laps -= round(laps[0] - POLE)  # it counts on from wherever the feed begins
    assert np.abs(laps - STOPPER.laps(a[:, 0])).max() * LENGTH < 5
    stop = STOPPER.when(3 + np.array(LANE))
    assert (in_lane == ((a[:, 0] > stop[0]) & (a[:, 0] < stop[1]))).mean() > 0.998
    assert away.max() < 7, "halfway across to the pit lane"


def test_a_car_stays_on_its_own_road_where_the_track_crosses_itself():
    """Suzuka's figure of eight. A metre to the side, the nearest point can be on the bridge above."""
    a = np.linspace(0, 2 * np.pi, 800, endpoint=False)
    eight = p.Road.through(np.stack([900 * np.sin(a), 350 * np.sin(2 * a), 0 * a], axis=1))
    share = np.linspace(0, 1.999, 3000)
    laps, _, _ = p.follow(eight, None, np.column_stack([share * 90, beside(eight, share, 1.0)]))
    assert np.abs(laps - share).max() * eight.length < 5


def test_a_pit_lane_beside_a_straight_that_heads_the_other_way():
    """Monaco: the nearest piece of track to a car in its pit box is one it drives in the other direction."""
    bend = np.linspace(-np.pi / 2, np.pi / 2, 12)
    track = p.Road.through(np.vstack([[[x, 0, 0] for x in range(500, 1000, 25)], np.column_stack([1000 + 20 * np.cos(bend), 20 + 20 * np.sin(bend), 0 * bend]),
                                      [[x, 40, 0] for x in range(975, 0, -25)], np.column_stack([-20 * np.cos(bend), 20 - 20 * np.sin(bend), 0 * bend]), [[x, 0, 0] for x in range(25, 500, 25)]]))
    pits = p.Road.through(np.array([[x, 28.0, 0] for x in range(320, 700, 20)]), loop=False)
    lane = p.Lane(pits, -0.09, 0.09)
    laps, in_lane, _ = p.follow(track, lane, np.column_stack([np.arange(40), pits.at(np.linspace(0, 1, 40))]))
    assert in_lane.all()
    assert laps - round(laps[0]) == pytest.approx(np.linspace(-0.09, 0.09, 40), abs=1e-3)


def test_a_pit_lane_that_passes_under_the_track():
    """Abu Dhabi: at the tunnel a sample is on both roads, so the ones before and after it decide."""
    across = beside(TRACK, np.full(41, 0.5), 1.0) + np.outer(np.linspace(-100, 100, 41), (beside(TRACK, np.array([0.5]), 1.0) - TRACK.at([0.5]))[0])
    lane = p.Lane(p.Road.through(across, loop=False), 0.48, 0.52)
    t = np.arange(41) / 4
    assert p.follow(TRACK, lane, np.column_stack([t, across]))[1].all()
    assert not p.follow(TRACK, lane, np.column_stack([t, TRACK.at(np.linspace(0.4, 0.6, 41))]))[1].any()


def test_the_pit_lane_is_found_from_the_cars_that_drove_through_it():
    visits = []
    for lap in (2, 3, 4):
        came, left = (car := Drive(POLE, 1.0, 5, [lap])).when(lap + np.array(LIMIT))
        visits.append(seen_by_the_feed(car, came - 20 + lap / 10, left + 20))
    lane = p.pit_lane(TRACK, visits)
    middle = lane.road.points[12:-12]
    assert PITS.find(middle)[1].max() < 0.3
    assert TRACK.find(lane.road.points[[0, -1]])[1].max() < 0.1, "it joins the track at both ends"
    assert [lane.start, lane.end] == pytest.approx(LANE, abs=0.02)
    heading = np.unwrap(np.arctan2(*np.diff(lane.road.points[:, :2], axis=0).T[::-1]))
    assert np.degrees(np.abs(np.diff(heading))).max() < 25, "no kinks where cars hop across"
    assert p.pit_lane(TRACK, visits[:2]) is None, "two visits are not enough to tell the usual from the odd"


def test_a_pit_lane_borrowed_from_another_season_is_moved_to_fit():
    lane = p.Lane(p.Road.through(np.vstack([TRACK.at([-0.06]), PITS.points, TRACK.at([0.07])]), loop=False), -0.06, 0.07, [-0.04, 0.05])
    later = p.Road(np.roll(TRACK.points, -10, axis=0))  # the same track, traced from 60 m further on
    moved = lane.beside(later)
    assert [moved.start, moved.end, *moved.timed] == pytest.approx(np.array([-0.06, 0.07, -0.04, 0.05]) - 10 / TRACK.pieces, abs=1e-3)


def test_a_car_is_placed_in_the_pit_lane_only_on_the_laps_it_stopped():
    circuit = p.Circuit(TRACK, RHYTHM, 0.0, [0.3, 0.7], POLE, KNOWN_LANE)
    laps = np.array([1.97, 2.97, 3.0, 3.03, 3.5, 4.0])
    where = circuit.place(laps, [3])
    in_lane = PITS.find(where)[1] < 0.1
    assert in_lane.tolist() == [False, True, True, True, False, False]
    assert np.allclose(where[~in_lane], TRACK.at(laps[~in_lane]))


# ─── reading the feed ─────────────────────────────────────────────────────────

def test_a_frozen_feed_is_told_from_a_standing_car():
    driving = [[t, 50.0 * t, 0.0, 0.0] for t in np.arange(0, 10, 0.25)]
    pit_stop = [[t, 500.0, 0.0, 0.0] for t in np.arange(10, 13, 0.25)] + [[13.0, 501.0, 0.0, 0.0], [13.25, 504.0, 0.0, 0.0]]
    assert len(p.thaw(np.array(driving + pit_stop))) == len(driving + pit_stop), "a pit stop is real"

    frozen = [[t, 500.0, 0.0, 0.0] for t in np.arange(10, 13, 0.25)] + [[13.0, 700.0, 0.0, 0.0]]
    kept = p.thaw(np.array(driving + frozen))
    assert len(kept) == len(driving) + 2, "only the moment it froze and the moment it came back say anything"
    assert kept[-2, 0] == 10.0 and kept[-1, 0] == 13.0


def grid_getaway(after: float) -> dict[int, np.ndarray]:
    """Ten cars standing on the grid, each 10 m down the road `after` seconds past lights out."""
    t = np.arange(-15, 30, 0.25)
    gone = 10 * (np.maximum(t - after + 1.5, 0) / 1.5) ** 2
    return {n: np.column_stack([t, 100 - 8 * n + gone, 0 * t, 0 * t]) for n in range(10)}


def test_a_slow_timing_clock_shows_at_the_start():
    assert p.early_by(grid_getaway(p.GETAWAY)) == 0
    assert p.early_by(grid_getaway(-0.1)) == pytest.approx(1.9, abs=0.1), "2026 Austria"
    assert p.early_by(grid_getaway(20.0)) == 0, "late positions are the feed's problem, not the clock's"


def test_known_leaves_out_holes_and_their_blurred_edges():
    seen = p.known(lose(seen_by_the_feed(STOPPER), 20, 30)[:, 0], TIMES)
    assert seen[TIMES < 19].all() and seen[TIMES > 31].all()
    assert not seen[(TIMES > 19.5) & (TIMES < 30.2)].any()


# ─── the lap clock ────────────────────────────────────────────────────────────

def test_a_late_timing_message_is_corrected_with_the_lap_times():
    true = [0.0, 95.0, 185.0, 275.0, 365.0, 455.0, 545.0]
    feed = list(true)
    feed[3] += 11.7  # 2025 British GP: Verstappen's lap start arrived 11.7 s late
    lengths = [b - a for a, b in zip(true, true[1:])]
    assert p.settle_lap_starts(feed, lengths) == pytest.approx(true, abs=0.01)


def test_missing_lap_starts_are_filled_only_where_a_lap_time_links_them():
    nan = float("nan")
    out = p.settle_lap_starts([0.0, nan, nan, 270.0, nan], [93.0, None, None, 90.0])
    assert out[1] == pytest.approx(93.0)
    assert np.isnan(out[2]), "nothing says when lap three began"
    assert out[4] == pytest.approx(360.0)


def test_laps_are_counted_with_the_clock_and_the_line_with_the_position():
    clock = [0.0, 90.0, 300.0, 390.0]  # lap two was driven behind the safety car
    lap = lambda t, share: p.laps_driven(clock, t, share, 85.0)[0]  # noqa: E731
    assert lap(200.0, 0.13) == pytest.approx(1.13), "slow, but still on lap two"
    assert lap(91.0, 0.99) == pytest.approx(0.99), "the clock says lap two, the car hasn't crossed yet"
    assert lap(298.0, 0.01) == pytest.approx(2.01), "and the other way round"
    assert lap(80.0, 0.002) == pytest.approx(1.002), "ten seconds early, in the pit lane (2026 China)"
    assert lap(10.0, 0.1) == pytest.approx(0.1)
    assert lap(400.0, 0.2) == pytest.approx(3.2), "on the way back to the pits"
    assert [lap(-2.0, 0.97), lap(1.0, 0.98), lap(25.0, 0.97)] == pytest.approx([-0.03, -0.02, -0.03]), "waiting on the grid, behind the line"


def test_crossings_count_laps_but_not_the_getaway():
    assert p.crossings(TIMES, STOPPER.laps(TIMES) % 1) == pytest.approx(STOPPER.when(np.arange(1, 6)), abs=0.2)


def test_a_long_wait_in_the_pits_does_not_count_as_laps():
    """2026 Monza: an hour standing under a red flag outvoted the laps around it, and Alonso gained one."""
    times = np.arange(0, 4000, 1 / p.FINE_HZ)
    clock = [0.0, 100.0, 200.0, 3800.0, 3900.0]  # lap three takes an hour, nearly all of it standing just past the line
    laps = np.interp(times, [0, 200, 202, 3701, 3800, 4000], [0, 2, 2.02, 2.02, 3, 5])
    car = on_the_track(laps - 7, times)
    p.count_laps(car, times, clock, 100.0)
    assert car.laps == pytest.approx(laps)


# ─── what a car can do ────────────────────────────────────────────────────────

def test_skips_are_speeds_no_car_reaches():
    laps = 80 * TIMES / LENGTH
    assert p.skips(TIMES, laps, LENGTH) == []
    (when, metres), = p.skips(TIMES, laps + (TIMES >= 10) * 200 / LENGTH, LENGTH)
    assert when == pytest.approx(10, abs=0.6) and metres == pytest.approx(200 - (p.TOP_SPEED - 80) / 2, abs=1)


def effort(laps: np.ndarray) -> np.ndarray:
    """Acceleration in m/s²."""
    return np.diff(laps, 2) * LENGTH * p.FINE_HZ ** 2


def test_real_driving_passes_through_almost_untouched():
    truth = STOPPER.laps(TIMES)
    shaky = truth + np.random.default_rng(2).normal(0, 1.5, len(TIMES)) / LENGTH
    off = np.abs(p.drivable(shaky, LENGTH) - truth) * LENGTH
    assert np.median(off) < 0.6 and off.max() < 4
    pulled_in = STOPPER.when(3 + BOX)
    standing = (TIMES > pulled_in + 0.3) & (TIMES < pulled_in + STOPPED - 0.3)
    assert np.ptp(p.drivable(truth, LENGTH)[standing]) * LENGTH < 0.6, "a pit stop is still a stop"


@pytest.mark.parametrize("glitch, most", [
    pytest.param(lambda t: 25.0 * ((t > 200) & (t < 200.6)), 5, id="ahead for half a second"),
    pytest.param(lambda t: -60.0 * ((t > 200) & (t < 202)), 12, id="two seconds of being late"),
])
def test_a_glitch_no_car_could_drive_is_driven_past(glitch, most):
    """The feed likes to show a car a little ahead and then put it back. A plain average would brake and speed away."""
    truth = STOPPER.laps(TIMES)
    fixed = p.drivable(truth + glitch(TIMES) / LENGTH, LENGTH)
    assert np.abs(fixed - truth).max() * LENGTH < most
    assert effort(fixed).max() <= p.PULL + 0.01 and effort(fixed).min() >= -p.BRAKE - 0.01
    assert (np.diff(fixed) >= 0).all(), "nobody reverses"


def test_one_odd_sector_time_does_not_look_like_a_late_feed():
    readings = [(float(t), 0.05) for t in range(0, 100, 2)] + [(50.5, 9.0)]
    _, delay = p.steady_delay(readings)
    assert np.abs(delay).max() < 0.1
    late = [(float(t), 3.0 if 40 <= t < 60 else 0.0) for t in range(0, 100, 1)]
    when, delay = p.steady_delay(late)
    assert delay[(when > 45) & (when < 55)].min() == 3.0 and delay[when < 30].max() == 0


def test_retirement_time_ignores_a_blip_after_the_car_was_parked():
    metres = np.minimum(60 * np.maximum(TIMES, 0), 60 * 40)
    metres += 25 * np.clip(TIMES - 90, 0, 2)  # moved a little, much later
    assert p.last_movement(TIMES, metres / LENGTH, LENGTH) == pytest.approx(40, abs=0.5)
    assert p.last_movement(TIMES, 0 * TIMES, LENGTH) is None


@pytest.mark.parametrize("stands, then, last", [
    pytest.param(300, 14, 40, id="a truck takes it away (Leclerc, Monza 2026)"),
    pytest.param(300, 55, 380, id="it waited for a red flag to end and raced on"),
    pytest.param(4, 14, 84, id="it spun and limped back to the pits"),
])
def test_a_ride_on_a_recovery_truck_is_not_driving(stands, then, last):
    times = np.arange(0, 500, 1 / p.FINE_HZ)
    metres = 60 * np.minimum(times, 40) + then * np.clip(times - 40 - stands, 0, 40)
    assert p.last_movement(times, metres / LENGTH, LENGTH) == pytest.approx(last, abs=0.5)


def test_a_recovery_truck_may_stop_on_its_way():
    times = np.arange(0, 500, 1 / p.FINE_HZ)
    metres = 60 * np.minimum(times, 40) + 14 * (np.clip(times - 240, 0, 30) + np.clip(times - 400, 0, 30))
    assert p.last_movement(times, metres / LENGTH, LENGTH) == pytest.approx(40, abs=0.5)


# ─── driving through holes ────────────────────────────────────────────────────

def test_drive_hits_every_known_moment_and_never_reverses():
    moments = [(0.0, 0.0), (30.0, 0.4), (80.0, 1.0), (170.0, 2.0)]
    times = np.arange(0, 170.01, 0.5)
    x = p.drive(moments, times, RHYTHM)
    assert (np.diff(x) >= 0).all()
    for t, want in moments:
        assert x[int(t * 2)] == pytest.approx(want, abs=1e-6)


def test_a_moment_no_car_could_reach_is_dropped():
    good = [(t, float(STOPPER.laps(t))) for t in np.arange(20, 250, 10.0)]
    wrong = (95.0, float(STOPPER.laps(95)) + 0.4)  # most of half a lap in five seconds
    kept = p.agree(good + [wrong], {20.0}, RHYTHM, LAP)
    assert wrong not in kept and len(kept) == len(good)


def test_a_moment_that_must_stay_wins_over_one_that_disagrees():
    moments = [(0.0, 0.0), (20.0, 0.6), (22.0, 0.26), (40.0, 0.5)]
    kept = p.agree(moments, {0.0, 22.0, 40.0}, STEPS, 80.0)
    assert [t for t, _ in kept] == [0.0, 22.0, 40.0]


def test_spaced_moments_keep_the_more_trusted_source():
    merged = p.spaced([(10.0, 1.0)], [(10.5, 1.02), (20.0, 1.2)], [(20.4, 1.21), (30.0, 1.4)])
    assert merged == [(10.0, 1.0), (20.0, 1.2), (30.0, 1.4)]


def test_readings_the_car_could_not_come_back_from_are_given_up():
    """The feed shows the car driving off, loses it, then finds it still in its slot (2026 Malaysia, Lawson)."""
    times = np.arange(0, 200, 1 / p.FINE_HZ)
    clock = [0.0, 80.0, 180.0]  # waits 20 s just before the end of lap two, for a restart
    laps = np.interp(times, [0, 80, 158, 178, 200], [0, 1, 1.975, 1.975, 2.25])
    car = on_the_track(np.where((times > 158) & (times < 170), 1.975 + (times - 158) / 80, laps), times)
    car.seen[(times >= 168) & (times <= 176)] = False
    (a, b), = p.stretches(~car.seen)
    a2, b2 = p.widen(car, times, clock, 80.0, a, b)
    assert b2 == b and times[a2] == pytest.approx(158, abs=1.0), "back to when it stopped in its slot"
    assert not car.seen[a2:b2].any() and car.seen[a2 - 1]


# ─── the grid ─────────────────────────────────────────────────────────────────

def pole(waiting: list[np.ndarray]) -> float | None:
    """Metres from the timing line to pole position, from each car's (time, metres from the line) samples in grid order."""
    cars = {n: p.Car(np.column_stack([a[:, 0], a[:, 1] / LENGTH, 0 * a[:, 0]]), *[np.zeros(0)] * 4) for n, a in enumerate(waiting)}
    found = p.pole_position(SimpleNamespace(green=0.0, numbers=list(cars)), LENGTH, cars, list(cars))
    return None if found is None else found * LENGTH


def test_pole_position_comes_from_every_car_on_the_grid():
    t = np.arange(-9, 0, 0.25)
    slots = [np.column_stack([t, np.full(len(t), 150.0 - 8 * place)]) for place in range(20)]
    slots[3][:, 1] = -300  # starts from the pit lane
    assert pole(slots) == pytest.approx(150, abs=1)
    assert pole(slots[:2]) is None, "two cars are not a grid"
    wet = [np.column_stack([a[:, 0], a[:, 1] - 40 * (n > 2) * n]) for n, a in enumerate(slots)]
    wet[2][:, 1] += 3
    assert pole(wet) == pytest.approx(150, abs=1), "when cars disagree, the front three decide"


def test_the_grid_is_found_from_a_feed_that_begins_during_the_start():
    """2026 Monaco: most cars first appear a second or two after lights out, already moving."""
    late = []
    for place, begins in enumerate([0.9, 1.4, 2.0, 2.3, 1.7]):
        t = np.arange(begins, 6, 0.25)
        late.append(np.column_stack([t, 40 - 8 * place + p.launched(t)]))
    assert pole(late) == pytest.approx(40, abs=1.5)


# ─── which laps ended in the pits ─────────────────────────────────────────────

def test_pit_laps_come_from_the_feed_or_else_from_the_stops():
    lane, car = KNOWN_LANE, stopper()
    assert p.pit_laps(car, lane, [], shown=True) == [3]
    unseen = p.Car(car.sampled, car.laps, np.zeros(len(TIMES), dtype=bool), car.seen, car.trusted)
    assert p.pit_laps(unseen, lane, [(0, 0, 3, 2.5)], shown=True) == [], "the feed says it drove past"
    assert p.pit_laps(unseen, lane, [(0, 0, 3, 2.5)], shown=False) == [3], "a feed that never shows the pit lane (2026 China)"
    lost = p.Car(car.sampled, car.laps, car.in_lane, np.abs(car.laps - 3) > 0.2, car.trusted)
    assert p.pit_laps(lost, lane, [(0, 0, 3, 2.5)], shown=True) == [3], "nobody saw, but it stopped"
    assert p.pit_laps(car, None, [], shown=True) == []


def test_a_minute_on_the_grass_is_not_the_pit_lane():
    """2025 Melbourne: Piastri stood on the grass beside the pit entry, longer than his stop took."""
    car = stopper()
    beside_the_entry = np.repeat(np.flatnonzero(car.laps > 3 + (LANE[0] + LIMIT[0]) / 2)[0], 60 * p.FINE_HZ)
    i = np.sort(np.concatenate([np.arange(len(TIMES)), beside_the_entry]))
    waited = p.Car(car.sampled, car.laps[i], car.in_lane[i] & (car.laps[i] > 3 + LIMIT[0]), car.seen[i], car.trusted[i])
    assert p.pit_laps(waited, KNOWN_LANE, [], shown=True) == [3]
