// All ambience is synthesised locally. Noise, filters and short glissandi
// produce the environmental sounds without fetching recordings.
const surfaces = {
  // impact (Hz), scuff (Hz), duration, scuff level
  grass:  [120, 3400, 0.23, 0.090],
  gravel: [180, 2400, 0.21, 0.140],
  stone:  [195, 1450, 0.14, 0.080],
  wood:   [115,  750, 0.19, 0.065],
  tile:   [250, 2100, 0.12, 0.072],
};
const songPosts = [[-9, 5, -10], [9, 5, 10], [-46, 6, 40], [-50, 4, -30], [46, 5, -27], [51, 5, 29]];
const random = (lo, hi) => lo + Math.random() * (hi - lo);

function noise(ctx) {
  // Independent samples at each end make the join indistinguishable from
  // any other two neighbouring samples of white noise.
  const buffer = ctx.createBuffer(1, 4 * ctx.sampleRate, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = 2 * Math.random() - 1;
  return buffer;
}

function gain(ctx, destination, value = 0) {
  const node = ctx.createGain();
  node.gain.value = value;
  node.connect(destination);
  return node;
}

function at(ctx, destination, [x, y, z], radius = 4) {
  const panner = ctx.createPanner();
  panner.panningModel = 'equalpower';
  panner.distanceModel = 'inverse';
  panner.refDistance = radius;
  panner.rolloffFactor = 1.4;
  panner.setPosition(x, y, z);
  panner.connect(destination);
  return panner;
}

function soundscape(ctx) {
  const master = gain(ctx, ctx.destination);
  const environment = gain(ctx, master), steps = gain(ctx, master), weather = gain(ctx, master);
  const outside = gain(ctx, environment);
  const hiss = noise(ctx);
  function filtered(destination, type, frequency, level, q = 0.7, loop = true) {
    const volume = gain(ctx, destination, level);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    filter.connect(volume);
    const source = ctx.createBufferSource();
    source.buffer = hiss;
    source.loop = loop;
    source.connect(filter);
    if (loop) source.start(0, random(0, 3));
    return { source, filter, volume };
  }
  const wind = filtered(outside, 'lowpass', 240, 0.09);
  const rustle = filtered(outside, 'bandpass', 2400, 0.01, 1.2);
  const downpour = filtered(weather, 'bandpass', 3700, 0, 0.5);
  const drizzle = filtered(weather, 'bandpass', 6400, 0, 1.4);
  filtered(environment, 'lowpass', 120, 0.055);
  const fountain = at(ctx, outside, [0, 1.1, 0], 3);
  filtered(fountain, 'bandpass', 1300, 0.16, 0.85);
  filtered(fountain, 'highpass', 3200, 0.044);
  const lake = filtered(at(ctx, outside, [53, 0, 25], 9), 'bandpass', 560, 0.08, 0.48);
  filtered(at(ctx, outside, [46, 0, -30], 5), 'bandpass', 900, 0.055, 0.57);
  const perches = songPosts.map(post => at(ctx, outside, post, 7));

  function note(output, start, duration, from, to, amplitude) {
    const volume = gain(ctx, output);
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(amplitude, start + duration * 0.2);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    const source = ctx.createOscillator();
    source.frequency.setValueAtTime(from, start);
    source.frequency.exponentialRampToValueAtTime(to, start + duration * 0.76);
    source.connect(volume);
    source.start(start);
    source.stop(start + duration + 0.01);
  }

  function footfall(surface) {
    const [impact, scuff, duration, level] = surfaces[surface] ?? surfaces.grass;
    const start = ctx.currentTime;
    const hard = surface === 'wood' || surface === 'tile' || surface === 'stone';
    note(steps, start, duration, impact * 1.1, impact * 0.46, hard ? 0.082 : 0.043);
    const { source, volume } = filtered(steps, 'bandpass', scuff * random(0.82, 1.14), 0, 0.68, false);
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(level, start + 0.021);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.start(start, random(0, 3), duration);
  }

  let metres = 0, nextSong = 2, nextStep = 0, nextDrop = 0, nextMix = 0;
  const fade = (node, target, seconds = 0.09) => node.gain.setTargetAtTime(target, ctx.currentTime, seconds);
  function update(dt, p, climate, indoor, surface, speed, settings) {
    const time = ctx.currentTime;
    metres += speed * dt;
    if (speed < 0.06) metres = 0;
    if (metres > 0.76 && time >= nextStep) {
      if (settings.steps) footfall(surface);
      metres = 0;
      nextStep = time + 0.31;
    }
    if (time < nextMix) return;
    nextMix = time + 0.05;

    const listener = ctx.listener;
    const pan = -Math.sin(p.yaw), forward = -Math.cos(p.yaw);
    if (listener.positionX) {
      for (const [param, target] of [
        [listener.positionX, p.x], [listener.positionY, p.y + 1.6], [listener.positionZ, p.z],
        [listener.forwardX, pan], [listener.forwardZ, forward],
      ]) param.setTargetAtTime(target, time, 0.035);
    } else {
      listener.setPosition(p.x, p.y + 1.6, p.z);
      listener.setOrientation(pan, 0, forward, 0, 1, 0);
    }
    const breeze = climate.wind;
    const gust = 0.71 + 0.19 * Math.sin(time * 0.52) + 0.1 * Math.cos(time * 1.7);
    fade(master, settings.mute ? 0 : settings.volume, 0.03);
    fade(environment, settings.ambient);
    fade(weather, settings.weatherVolume * (indoor ? 0.24 : 1));
    fade(steps, settings.steps);
    fade(outside, indoor ? 0.14 : 1, 0.28);
    wind.filter.frequency.setTargetAtTime(240 + 370 * gust * breeze, time, 0.2);
    fade(wind.volume, gust * (0.067 + breeze * 0.28));
    fade(rustle.volume, gust * (0.019 + breeze * 0.082));
    fade(downpour.volume, 0.13 * climate.rain);
    fade(drizzle.volume, (0.11 - 0.04 * gust) * Math.sqrt(climate.rain));
    fade(lake.volume, 0.085 + 0.057 * Math.sin(time * 1.7));

    if (time >= nextDrop && p.x ** 2 + p.z ** 2 < 18 ** 2) {
      const base = random(390, 1250);
      note(fountain, time, random(0.06, 0.17), base, base * 1.7, 0.032);
      nextDrop = time + random(0.11, 0.56);
    }
    if (time >= nextSong && climate.rain < 0.4 && !indoor) {
      const perch = perches[Math.floor(Math.random() * perches.length)];
      const day = climate.daylight > 0.33;
      const base = day ? random(1490, 2480) : random(3200, 3600);
      const count = day ? 2 + Math.floor(random(0, 3)) : 5;
      for (let i = 0; i < count; ++i) {
        if (day) {
          note(perch, time + 0.19 * i, random(0.12, 0.27),
            base * random(0.92, 1.26), base * random(0.65, 1.66), 0.059);
        } else {
          note(perch, time + 0.092 * i, 0.068, base, base * 1.03, 0.018);
        }
      }
      nextSong = time + random(3.4, 8.8);
    }
  }
  return { update, silence: () => { nextMix = 0; fade(master, 0, 0.012); } };
}

export function createAudio(settings) {
  let ctx, mixer, paused = false;
  return {
    // Call directly from a keyboard or pointer gesture. Browsers may refuse
    // audio, in which case exploration stays available in silence.
    unlock() {
      const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Context || settings.mute) return;
      try {
        if (!ctx) {
          ctx = new Context();
          mixer = soundscape(ctx);
        }
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
      } catch {
        ctx?.close().catch(() => {});
        ctx = mixer = null;
      }
    },
    update(dt, player, climate, indoor, surface, speed) {
      if (paused || !mixer || ctx.state !== 'running') return;
      mixer.update(dt, player, climate, indoor, surface, speed, settings);
    },
    pause(value) { paused = value; if (paused) mixer?.silence(); },
    dispose() {
      ctx?.close().catch(() => {});
      ctx = mixer = null;
    },
  };
}
