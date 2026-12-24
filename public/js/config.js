// Westway Forwarding — Yard Configuration & Constants
window.WW = window.WW || {};

WW.Config = {
  WORLD_W: 2660,
  WORLD_H: 2280, // Extra 380px open turnaround room at the bottom of the yard
  YARD_EAST_X: 2384,    // East perimeter fence line
  ASPHALT_SPLIT_Y: 820, // North = Paved Terminal, South = Unpaved Gravel Back Yard

  // Two-Way Paved Street on the right-hand side of the yard
  ROAD: {
    xStart: 2400,
    width: 260,
    southLaneX: 2458, // Left lane (heading South / down — well clear of center divider)
    northLaneX: 2588  // Right lane (heading North / up from bottom)
  },

  // Dispatcher Office & Terminal Building (North — compact roof for more yard space)
  OFFICE: { x: 120, y: 20, w: 380, h: 180 }, // L-shaped wing on left with panoramic yard windows
  DOCK_BUILDING: { x: 500, y: 20, w: 1320, h: 110 },
  BUILDING_SOUTH_WALL_Y: 130,

  // Main Gate / Highway Entrance (East side of paved apron)
  GATE: {
    x: 2360,
    y: 520,
    entryWaypoint: { x: 2050, y: 520 },
    stagingWaypoint: { x: 1200, y: 560 },
    exitWaypoint: { x: 2480, y: 520 }
  },

  // Selectable Player Tractor Models (Single-Axle Shunt + Double-Axle Highway Rigs)
  TRACTOR_MODELS: {
    shunt: {
      id: "shunt",
      name: "Westway Shunt (1-Axle)",
      axles: 1,
      length: 128,
      width: 42,
      wheelbase: 78,
      fifthWheelOffset: -46, // Generous catwalk gap behind shunt cab
      maxSteer: 0.56,
      cabBackOffset: 18,
      frontOffset: 62,
      rearOffset: 64,
      hoodColor: "#ffffff",
      hasLongNose: false
    },
    peterbilt: {
      id: "peterbilt",
      name: "Peterbilt 379 (2-Axle)",
      axles: 2,
      length: 162,
      width: 44,
      wheelbase: 102,
      fifthWheelOffset: -58, // ~6 ft clear stretch-frame gap behind sleeper
      maxSteer: 0.54,
      cabBackOffset: 6,
      frontOffset: 80,
      rearOffset: 80,
      hoodColor: "#b71c1c",
      hasLongNose: true
    },
    white: {
      id: "white",
      name: "White Road Boss (2-Axle)",
      axles: 2,
      length: 152,
      width: 44,
      wheelbase: 94,
      fifthWheelOffset: -54, // Longer frame -> ~5.5 ft clear gap behind cab
      maxSteer: 0.53,
      cabBackOffset: 4,
      frontOffset: 74,
      rearOffset: 76,
      hoodColor: "#f5f7fa",
      hasLongNose: true
    },
    scania: {
      id: "scania",
      name: "Scania R-Series (2-Axle)",
      axles: 2,
      length: 136,
      width: 44,
      wheelbase: 82,
      fifthWheelOffset: -48, // Longer frame -> ~5 ft clear gap behind cab-over
      maxSteer: 0.55,
      cabBackOffset: 14,
      frontOffset: 66,
      rearOffset: 68,
      hoodColor: "#455a64",
      hasLongNose: false
    }
  },

  // Shunt Truck (Longer chassis, fifth wheel well behind the cab so cables are visible)
  TRUCK: {
    length: 112,
    width: 42,
    wheelbase: 68,
    fifthWheelOffset: -36, // Further back from cabin
    // Incremental speed notches: R3 (-3) to F5 (+5)
    minNotch: -3,
    maxNotch: 5,
    fwdStep: 0.42,
    revStep: 0.35,        // Bobtail reverse step
    coupledRevStep: 0.16, // Fine, slow reverse step when coupled to a trailer!
    accelLerp: 0.08,
    brake: 0.18,
    maxSteer: 0.56,
    steerRateMin: 0.011,
    steerRateMax: 0.030,
    steerReturnFwd: 0.96,
    steerReturnRev: 0.99
  },

  // 53' Dry Van Trailer
  TRAILER: {
    length: 226,
    width: 44,
    kingpinOffset: 90, // Forward of trailer center
    axleOffset: -78    // Rear tandem axle behind trailer center
  },

  // Economy / Pay & Damage
  ECONOMY: {
    perfectPay: 120,
    goodPay: 90,
    iffyPay: 55,
    buildingDamagePenalty: 50
  },

  // Perimeter Light Posts around Terminal & Gravel Yard
  LIGHT_POSTS: [
    // North building / apron edge
    { x: 110, y: 210 }, { x: 640, y: 138 }, { x: 1180, y: 138 }, { x: 1740, y: 138 }, { x: 2310, y: 150 },
    // Mid-yard transition & gate
    { x: 60, y: 540 }, { x: 2320, y: 410 }, { x: 2320, y: 630 },
    { x: 60, y: 830 }, { x: 2340, y: 830 },
    // Gravel parking yard perimeter (West, East & South fence)
    { x: 60, y: 1150 }, { x: 60, y: 1550 }, { x: 60, y: 1920 }, { x: 60, y: 2220 },
    { x: 2340, y: 1150 }, { x: 2340, y: 1550 }, { x: 2340, y: 1920 }, { x: 2340, y: 2220 },
    { x: 750, y: 2230 }, { x: 1200, y: 2230 }, { x: 1650, y: 2230 }
  ],

  // Generate 10 Dock Doors (North — tighter, realistic spacing)
  createDockDoors() {
    const doors = [];
    const startX = 620;
    const spacing = 118;
    for (let i = 1; i <= 10; i++) {
      doors.push({
        id: `D${i}`,
        label: `Door ${i}`,
        type: "dock",
        x: startX + (i - 1) * spacing,
        y: 250,
        angle: Math.PI / 2,
        doorX: startX + (i - 1) * spacing,
        doorY: 130
      });
    }
    return doors;
  },

  // Generate 20 Gravel Yard Stalls (W1-W10 West, E1-E10 East)
  createGravelStalls() {
    const stalls = [];
    const startY = 925;
    const spacingY = 96;
    for (let i = 1; i <= 10; i++) {
      stalls.push({
        id: `W${i}`,
        label: `West ${i}`,
        type: "gravel",
        x: 240,
        y: startY + (i - 1) * spacingY,
        angle: 0
      });
      stalls.push({
        id: `E${i}`,
        label: `East ${i}`,
        type: "gravel",
        x: 2160,
        y: startY + (i - 1) * spacingY,
        angle: Math.PI
      });
    }
    return stalls;
  }
};
