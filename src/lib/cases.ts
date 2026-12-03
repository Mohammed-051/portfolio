// Case-study text for the featured boards: the key decisions, each with its reason, and the result. Board only: imported by
// ProjectBoard.tsx (lazy chunk), so none of it weighs on the first load. Facts only, from each project's repo and docs; credit
// only the owner's part. A featured project without an entry here shows neither section (Climate Controller, high level only: no patent,
// PCB schematic, PCB layout, firmware code or logic, or circuit values. Owner-approved exceptions: the 3D render of the board as
// its hero image, and, from 2026-12-03, the public Wokwi simulator's wiring diagram, its running readings and a close-up of its
// sensor and relay area. The code view is never shown. SMART-LIFE: no children, learner data or results).

export const CASE = { decisions: "Key decisions", result: "Result", glance: "At a glance", what: "What it is", role: "My role" } as const;

// glance: the result in one line, for the strip under the title (a reviewer's first screen). A shortening of `result`,
// never a new fact.
export const CASES: Partial<Record<string, { decisions: string[]; result: string; glance: string }>> = {
  "glitched-server": {
    decisions: [
      "Lines, circles and the portal ring come from our own Bresenham, DDA and Midpoint circle routines, not OpenGL's shape helpers: integer maths, and every pixel under our control.",
      "The guardian chases by breadth-first search over the level's 20 × 20 grid, and searches again only when the player reaches a new cell or the level changes, not every frame.",
      "Each level is data: a grid with its own room height, wall colour, fog density, guardian size and speed, and the score needed to leave, so the second level needed no new code.",
    ],
    result: "Completed: a playable game with an intro, a menu, two levels, and win and game-over screens. The public repo builds and runs in Code::Blocks with MinGW and FreeGLUT.",
    glance: "Completed: a playable two-level game, and the public repo builds and runs.",
  },
  "smart-life": {
    decisions: [
      "A boot scene holds the AR camera, every marker target, the state machine and Firebase for the whole routine, and one step scene at a time loads beside it, so nothing restarts between steps.",
      "The Vuforia image targets are built at start from the 10 generated marker cards, so there is no target database to download.",
      "One state machine owns the step and its status: marker scans and the guardian's voice commands (skip, reset, pause, resume) both go through it, and it checks the marker order.",
      "Speech recognition sits behind an interface, so it can be stubbed in the Unity Editor, and Firebase runs with offline persistence.",
    ],
    result: "In development. Version 1, the Morning Routine, has its boot scene and 16 step scenes, and the first Android build, v0.0.1, comes from a batch build.",
    glance: "In development: Morning Routine V1 has 16 step scenes, and the first Android build is v0.0.1.",
  },
  krishinexus: {
    decisions: [
      "The amount is the biggest text on every money screen. Before the redesign it sat in body text.",
      "Every bid, sale and listing shows the amount, any fee and who receives it before a confirm button, then a tick and a receipt: the trust pattern of Bangladesh's mobile-money apps.",
      "Home is a short grid of big icon tiles with Bangla labels, and one colour is kept for everything voice, because research on low-literacy users found text-only screens unusable and voice is how many farmers get past reading.",
      "The redesign changed the look only: every route, API call, role mapping, Bangla and English text and the offline mode stayed as they were.",
    ],
    result: "The Krishi Wallet redesign merged into the team's Android app (18 files). Team Heat Wave is through to the final round of the International AI Builders Congress 2026; the final showcase is on 26 December 2026 at Daffodil International University.",
    glance: "My Krishi Wallet redesign merged into the team's Android app; the team is a finalist, with the final on 26 December 2026.",
  },
  "climate-controller": {
    decisions: [
      "The fan switches on and off at different temperatures, not one cut-off, so it does not flicker on and off when the room sits near the limit.",
      "Humidity overrides everything else, because in a damp storeroom mould is the bigger risk than heat.",
      "If the sensor stops reading, the controller stops switching and shows an error, so a bad reading never runs the relay.",
      "The screen always shows why the fan is on, so staff can see what the controller is doing without a laptop.",
    ],
    result: "Simulated prototype. The PCB is designed and not yet fabricated. Logic tested in the Wokwi simulator. In simulation the switching held steady near the limit, and a lost sensor reading stopped the simulated controller. The next step is remote monitoring over Wi-Fi.",
    glance: "Simulated prototype: the PCB is designed, not fabricated; logic tested in the Wokwi simulator.",
  },
};
