// The Lab entries, apart from content.ts so only the Lab chunks load them (the shared chunk has a size budget).
import { UI } from "./site.ts";

/* Lab, ordered by n: the live bench, the log, then real entries as they land (no placeholders are shown). This one array feeds the Lab rows
 * (Lab.tsx), the no-JS page and the 3D tray (world/lab.ts: one paper card per entry, the tray sizes itself to the count).
 * Fields: n = the L.xx number (keep them in order); id = unique slug; kind = the small caps label on the card ("live" for
 * the bench, "figure" for a visual piece, "log" for a note); title = the card heading (short, two lines at most);
 * line = one honest sentence under the row title; date = optional, shown under the number; load "bench" renders the
 * live bench; dummy: true marks a placeholder and shows the "Placeholder" chip on the row and the card.
 * To swap one in: replace its title and line with the real work and delete `dummy: true`. To add or drop an entry, edit
 * the array; nothing else changes. */
export type LabEntry = {
  n: string; id: string; kind: "live" | "figure" | "log" | "render" | "circuit"; title: string; line?: string;
  date?: string; load?: "bench" | "dither" | "plot"; ratio?: string; alt?: string; dummy?: true; href?: string;
};
/* Renders: the owner's ArtStation (picked 2026-12-13); lines say only what the pieces show or their own captions say.
 * Circuits: his Wokwi and Tinkercad accounts. Wokwi dials stand in for sensors in simulation. The Climate Controller is
 * left out: it is in Work, high level only. */
const AS = "https://www.artstation.com/artwork/", WK = "https://wokwi.com/projects/";
export const LAB: LabEntry[] = [
  { n: "L.01", id: "bench", kind: "live", title: UI.bench.heading, line: UI.bench.side, load: "bench" },
  { n: "L.02", id: "forgotten-chair", kind: "render", title: "The Forgotten Chair", line: "An abandoned chair taken back by a misty forest, rendered in Blender Cycles. The moss on the seat is about 330,000 strands grown with Geometry Nodes.", href: `${AS}V8BxPg` },
  { n: "L.03", id: "gardenia", kind: "render", title: "Gardenia", line: "Product visualization: a serum bottle among white gardenias.", href: `${AS}4N0wg2` },
  { n: "L.04", id: "dreaming-in-purple", kind: "render", title: "Dreaming in Purple", line: "A low-poly isometric bedroom in purple light.", href: `${AS}3E0RBY` },
  { n: "L.05", id: "quiet-room", kind: "render", title: "The Quiet Room", line: "A cinematic interior: a leather sofa in a dim, quiet room.", href: `${AS}GvwR0Q` },
  { n: "L.06", id: "acsa", kind: "circuit", title: "A.C.S.A. Sorting Arm", date: "Jul 2026", line: "Tinkercad. A two-joint Arduino Uno arm that works out its own joint angles from X, Y coordinates with inverse kinematics, run by a non-blocking state machine and an HC-SR04 ultrasonic sensor.", href: "https://www.tinkercad.com/things/4JQBWkFvN94-acsa-autonomous-coordinate-based-sorting-arm" },
  { n: "L.07", id: "greenhouse", kind: "circuit", title: "Greenhouse Climate Controller", line: "Wokwi. An Arduino Uno reads a DHT22, a light sensor and a rain sensor, and drives a servo, a relay-switched motor and a 16x2 LCD.", href: `${WK}471831200430707713` },
  { n: "L.08", id: "gas-isolation", kind: "circuit", title: "Hazardous Gas Isolation System", line: "Wokwi. An MQ-2 gas reading is checked against a threshold dial; a servo valve, a relay-switched exhaust fan and a 16x2 LCD respond.", href: `${WK}471832855763193857` },
  { n: "L.09", id: "smart-cabin", kind: "circuit", title: "Acoustic-Triggered Smart Cabin", line: "Wokwi. A clap sensor, an LM35 room temperature and a thermostat dial drive a servo, a relay-switched fan and a 16x2 LCD.", href: `${WK}471842554132194305` },
  { n: "L.10", id: "media-controller", kind: "circuit", title: "Media Controller", line: "Wokwi. A rotary encoder, an OLED screen and a buzzer on an Arduino Uno.", href: `${WK}466466489060994049` },
];
