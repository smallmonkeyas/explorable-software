let paused = false;
let tick = 0;
let simulationTimeMs = 0;
let npc = {x: -2, z: 1, state: "walking_to_device", target: 0};
const waypoints = [
  {x: 0, z: 1, state: "observing_protocol_device"},
  {x: 4, z: -2, state: "checking_remote_model"},
  {x: -3, z: -2, state: "reviewing_base_notes"}
];

function snapshot() {
  return {
    tick,
    simulation_time_ms: simulationTimeMs,
    paused,
    npc,
    remote: {queue: tick % 7, health: "MODEL_ONLY", processed: Math.floor(tick / 20)},
    base: {energy: 100 - (tick % 20), stored_research: 1}
  };
}

function advance() {
  if (!paused) {
    tick += 1;
    simulationTimeMs += 50;
    const target = waypoints[npc.target];
    const dx = target.x - npc.x;
    const dz = target.z - npc.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.08) {
      if (tick % 40 === 0) {
        npc.target = (npc.target + 1) % waypoints.length;
        npc.state = "walking_to_next_station";
      } else {
        npc.state = target.state;
      }
    } else {
      const step = Math.min(distance, 0.035);
      npc.x += dx / distance * step;
      npc.z += dz / distance * step;
    }
  }
  postMessage(snapshot());
}

setInterval(advance, 50);
onmessage = event => {
  if (event.data.type === "pause") {
    paused = Boolean(event.data.value);
    postMessage(snapshot());
  }
  if (event.data.type === "reset") {
    tick = 0;
    simulationTimeMs = 0;
    npc = {x: -2, z: 1, state: "walking_to_device", target: 0};
    postMessage(snapshot());
  }
};
