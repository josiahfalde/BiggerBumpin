# Bumperjack

An original bumper-car party game for up to 8 cars on one screen. Phones, Xbox controllers and the keyboard all work as controllers, and bots fill the empty cars.

## Run it

Needs [Node.js](https://nodejs.org) (written on version 22).

```
cd bumperjack
npm install
node server.js --open
```

On Windows, double-click `Play Bumperjack.cmd` instead. Phones join by scanning the QR code on the same Wi-Fi.

| | Join | Drive | Boost | Item |
|---|---|---|---|---|
| Phone | Scan the code, tap Join | Left thumb | Boost | Item |
| Xbox controller | A | Left stick | A or right trigger | B or X |

On the keyboard, Left Shift joins with W A S D, and Enter joins with the arrow keys.

## What works

Eighteen games on seven maps:

| Game | Aim |
|---|---|
| Overboard | The floor falls away; stay on deck |
| Hockey | Ice, a puck, and goals you can drive into |
| Pearl Rush | Carry the most pearls |
| Beach Ball | Knock the ball into their goal |
| Fresh Paint | Paint the most deck |
| Gull Trouble | Bump for points, dodge the gull |
| Own the Puck | The puck takes your colour; hold it longest in five minutes |
| King of the Hill | Hold the ring |
| Capture the Flag | Bring their flag home |
| Wreckers | Break the other cars; they come back, you score |
| Scrap | No coming back: last car running, with saws out of the walls |
| Short Fuse | Pass the bomb |
| Rust | Stay clean |
| Live Wire | Charge up, then park on the light |
| Wrecking Buoy | Every car tows a buoy; swing round and sling it into the others |
| Ninepins | Smash the racks; a clean sweep is a strike |
| No Vacancy | Too few parking bays: be in one at the buzzer or get towed |
| Puffer | One car swells up and scores; knock the air out of it and take over |

- Own the Puck, King of the Hill, Wreckers, Scrap, Live Wire, Wrecking Buoy and Ninepins can be played solo or in teams
- Mix: every game of the party is a different one
- Pickups, including a magnet that pulls the puck and a shield that knocks it away
- Long, box-shaped cars that steer from the front: the nose leads, and the tail whips round to hit things
- Parties of 1 to 10 games that end on a leaderboard, run from the TV or from a phone
- Eight drivers, paint, patterns, flags and items
- A solo season of five cups
- Two announcers, the Commander and the Professor, who chat through the match (Settings turns them off)
- Music and sound effects, all generated in the browser

Most testing uses simulated phones and controllers.

## Announcers

Their script is `tools/lines.txt`. After changing it, run `python tools/voices.py <model folder>` to record the new lines; the top of that file says what it needs. The voices are free stock ones, mixed and shaped, and not recordings of anyone.

## Code

Plain JavaScript with no build step. `public/js/sim.js` is the physics and runs in Node as well as the browser, so `node test/sim.test.js` plays whole bot matches without a screen. Three.js r128 (MIT) is in `public/lib`.
