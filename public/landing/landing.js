/* MillOS Landing Page Interactivity & Procedural Grain-Wave Backdrop */
(() => {
  'use strict';

  // The homepage and the versioned landing page share this script and its media.
  const assetBase = document.currentScript.src;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 1. Header surface separation on scroll
  const syncScrollHeader = () => {
    document.body.classList.toggle('scrolled', window.scrollY > 24);
  };
  syncScrollHeader();
  window.addEventListener('scroll', syncScrollHeader, { passive: true });

  // 2. Scroll reveal (progressive enhancement)
  if (!reducedMotion && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js-reveal');
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    document.querySelectorAll('.reveal').forEach((el) => io.observe(el));
  }

  // 4. Explainer Video overlay handoff & runtime display
  const video = document.getElementById('explainer-video');
  const overlay = document.getElementById('explainer-overlay');
  const durationEl = document.getElementById('explainer-duration');
  const errorEl = document.getElementById('explainer-error');

  if (video instanceof HTMLVideoElement && overlay instanceof HTMLButtonElement) {
    const chapters = document.querySelector('.film-chapters');
    const cues = [...chapters.querySelectorAll('button')];
    chapters.hidden = false;
    overlay.hidden = !video.paused;
    function updateChapter() {
      const active = cues.findLast((cue) => Number(cue.dataset.start) <= video.currentTime);
      for (const cue of cues) {
        if (cue === active) cue.setAttribute('aria-current', 'time');
        else cue.removeAttribute('aria-current');
      }
    }
    updateChapter();
    video.addEventListener('timeupdate', updateChapter);
    for (const cue of cues) {
      cue.addEventListener('click', () => {
        video.currentTime = Number(cue.dataset.start);
        updateChapter();
        overlay.click();
      });
    }
    const formatDuration = (sec) => {
      if (!Number.isFinite(sec) || sec <= 0) return '2:50';
      const total = Math.round(sec);
      const m = Math.floor(total / 60);
      const s = total % 60;
      return `${m}:${String(s).padStart(2, '0')}`;
    };

    video.addEventListener('loadedmetadata', () => {
      if (durationEl) durationEl.textContent = formatDuration(video.duration);
    });

    video.addEventListener('play', () => {
      overlay.hidden = true;
    });

    video.addEventListener('error', () => {
      if (errorEl) errorEl.hidden = false;
    });

    overlay.addEventListener('click', async () => {
      overlay.hidden = true;
      if (errorEl) errorEl.hidden = true;
      try {
        await video.play();
      } catch {
        overlay.hidden = false;
      }
    });
  }

  // 5. Interactive 4-Zone Production Flow Explorer
  const ZONES = {
    silos: {
      heading: 'Which silo feeds the line?',
      description:
        'Silos Alpha through Epsilon hold raw wheat and corn with real-time capacity tracking, feeding the milling floor according to the active customer commitment.',
      specs: [
        ['Equipment', '5 Silos (Alpha, Beta, Gamma, Delta, Epsilon)'],
        ['Routing', 'Wheat to flour · Corn to cornmeal'],
        ['Interlock', 'Batch history and mass balance'],
      ],
      img: './media/silo.webp',
      alt: 'A cutaway of Silo Alpha showing the grain level.',
    },
    mills: {
      heading: 'What happens between the rolls?',
      description:
        'Roller Mills R.M. 101 through 104 reduce grain stock on the main floor while tracking shaft RPM, bearing temperature, vibration, and maintenance headroom.',
      specs: [
        ['Equipment', '4 Roller Mills (R.M. 101 to 104)'],
        ['Telemetry', 'RPM, temperature, vibration & load tags'],
        ['Visual check', 'Direct inspection on the main hall floor'],
      ],
      img: './media/roller.webp?v=8ee2705a',
      alt: 'Cutaway showing grain passing between the two fluted rolls.',
    },
    sifters: {
      heading: 'What gets through the sieve?',
      description:
        'Mounted nine metres above the milling floor, Plansifters A, B, and C oscillate continuously to separate and grade flour streams before pneumatic spouting down to packing.',
      specs: [
        ['Equipment', '3 plansifters, nine metres above the floor'],
        ['Grade gate', 'Quality release controls outbound stock'],
        ['Access', 'Take the lift or climb to the gallery'],
      ],
      img: './media/sifter.webp',
      alt: 'The separated sieve decks inside a plansifter.',
    },
    packers: {
      heading: 'When can the truck leave?',
      description:
        'Three high-speed packer lines bag flour at up to 42 bags a minute. Crewed forklifts move released pallets to docked trucks, crediting revenue only when the dispatch manifest departs.',
      specs: [
        ['Throughput', '3 Packer Lines · up to 42 bags/minute'],
        ['Logistics', '2 crewed forklifts & scheduled bay trucks'],
        ['Revenue rule', 'Credited only on departed dispatch manifest'],
      ],
      img: './media/packer.webp',
      alt: 'Grain passing through a metering gate in the packer.',
    },
  };

  const zoneTabs = document.querySelectorAll('.zone-tab');
  const schematicNodes = document.querySelectorAll('.schematic-node');
  const zoneHeading = document.getElementById('zone-heading');
  const zoneDescription = document.getElementById('zone-description');
  const zoneSpecs = document.getElementById('zone-specs');
  const zoneImage = document.getElementById('zone-image');

  const selectZone = (key) => {
    const data = ZONES[key];
    if (!data) return;

    zoneTabs.forEach((btn) => {
      const active = btn.getAttribute('data-zone') === key;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    schematicNodes.forEach((node) => {
      node.classList.toggle('is-active', node.getAttribute('data-node') === key);
    });

    if (zoneHeading) zoneHeading.textContent = data.heading;
    if (zoneDescription) zoneDescription.textContent = data.description;
    if (zoneImage instanceof HTMLImageElement) {
      zoneImage.src = new URL(data.img, assetBase).href;
      zoneImage.alt = data.alt;
    }
    if (zoneSpecs) {
      zoneSpecs.replaceChildren(
        ...data.specs.map(([label, value]) => {
          const row = document.createElement('div');
          const dt = document.createElement('dt');
          const dd = document.createElement('dd');
          dt.textContent = label;
          dd.textContent = value;
          row.append(dt, dd);
          return row;
        })
      );
    }
  };

  zoneTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-zone');
      if (key) selectZone(key);
    });
  });

  // 6. Dual-Brain Mode Switcher
  const BRAINS = {
    heuristic: {
      tactical:
        'Active every 6 seconds: deterministic rule engine handles overheating triggers, preventive work orders, and dock interlocks completely offline at zero token cost.',
      strategic:
        'Paused in Heuristic mode. Switch to Hybrid or Strategic to bring contextual multi-shift reasoning into the control room.',
    },
    strategic: {
      tactical:
        'Paused in Strategic-only mode so you can observe pure model proposals across weather shifts, cascade risks, and batch priorities.',
      strategic:
        'Active every 45 seconds: evaluates why output is trailing, weighing restart costs against maintenance headroom to emit priced multi-step floor proposals.',
    },
    hybrid: {
      tactical:
        'Monitors every machine threshold deterministically every 6 seconds: catches overheating, raises preventive work orders, and coordinates forklift bay safety interlocks offline.',
      strategic:
        'Links Silo Delta load, Roller Mill 103 vibration, and an approaching storm every 45 seconds to propose diverting intake to Epsilon and staging outbound pallets indoors before 14:00.',
    },
  };

  const brainBtns = document.querySelectorAll('[data-brain]');
  const brainTactical = document.getElementById('brain-tactical');
  const brainStrategic = document.getElementById('brain-strategic');

  brainBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-brain');
      const cfg = mode ? BRAINS[mode] : null;
      if (!cfg) return;
      brainBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      if (brainTactical) brainTactical.textContent = cfg.tactical;
      if (brainStrategic) brainStrategic.textContent = cfg.strategic;
    });
  });

  // 7. Governance Charter Switcher
  const CHARTERS = {
    coordinator: {
      title: 'Coordinator-led charter',
      text: 'Test how central scheduling handles urgent Friday deliveries, Monday quality inspection holds, and pressure cards while protected rest and revocable cover consent remain enforceable boundaries.',
    },
    team: {
      title: 'Team agreement charter',
      text: 'Compare shared shift scheduling against the exact same order plan and seed, logging role-owned objections, agreed remedies, and public relationship receipts across shifts.',
    },
    member: {
      title: 'Member governance charter',
      text: 'Explore cooperative governance inspired by Semco and Mondragon, keeping private explanations off the public record and separating illustrative workplace credits from mill accounts.',
    },
  };

  const charterBtns = document.querySelectorAll('[data-charter]');
  const charterTitle = document.getElementById('charter-title');
  const charterText = document.getElementById('charter-text');

  charterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-charter');
      const cfg = key ? CHARTERS[key] : null;
      if (!cfg) return;
      charterBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      if (charterTitle) charterTitle.textContent = cfg.title;
      if (charterText) charterText.textContent = cfg.text;
    });
  });

  // 8. Curated Gallery Switcher
  const SHOTS = {
    floor: {
      src: './media/milling-floor.jpg?v=6adca953',
      alt: 'The sifting gallery and its yellow railings above the roller mills and conveyors.',
      title: 'The roller floor',
      caption: 'From the gallery you can follow the pipes from the roller mills to the sifters above.',
    },
    control: {
      src: './media/control-room.webp?v=b7ff6a69',
      alt: 'Two operators at the control desk above the milling floor.',
      title: 'Above the line',
      caption:
        'From the glazed control room, the operators can see the machines behind the readings.',
    },
    delivery: {
      src: './media/delivery-ops.jpg?v=1f10023b',
      alt: 'A forklift operator beside the bag conveyor in the shipping lane.',
      title: 'Order-to-Dispatch Execution',
      caption:
        'Every commercial order tracks recipe routing, quality inspection release, and departed truck manifests.',
    },
    dusk: {
      src: './media/hall-dusk.jpg?v=27ea6b33',
      alt: 'The illuminated clock tower and loading bays after sunset, with the silos to the right.',
      title: 'Dusk Operations Across the Valley',
      caption:
        'Dynamic time-of-day and weather lighting across the glazed hall, yard floodlights, silos, and surrounding hills.',
    },
    planner: {
      src: './media/logistics-planner.jpg?v=4e95ef40',
      alt: 'MillOS in-browser logistics layout planner comparing current and proposed forklift routes and buffer staging.',
      title: 'In-Browser Logistics Layout Planner',
      caption:
        'Compare route distances and staging proposals side by side while the running mill continues uninterrupted.',
    },
  };

  const thumbBtns = document.querySelectorAll('[data-shot]');
  const galleryImg = document.getElementById('gallery-main-img');
  const galleryTitle = document.getElementById('gallery-title');
  const galleryCaption = document.getElementById('gallery-caption');

  thumbBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-shot');
      const shot = key ? SHOTS[key] : null;
      if (!shot) return;
      thumbBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      if (galleryImg instanceof HTMLImageElement) {
        galleryImg.src = new URL(shot.src, assetBase).href;
        galleryImg.alt = shot.alt;
      }
      if (galleryTitle) galleryTitle.textContent = shot.title;
      if (galleryCaption) galleryCaption.textContent = shot.caption;
    });
  });
})();
