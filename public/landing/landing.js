/* MillOS Landing Page Interactivity & Procedural Grain-Wave Backdrop */
(() => {
  'use strict';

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

  // 3. Procedural 3D perspective grain-wave canvas hero backdrop
  const canvas = document.getElementById('grain-field');
  if (canvas instanceof HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const cols = 48;
      const rows = 24;
      let width = 0;
      let height = 0;
      let rafId = 0;

      const resize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        width = canvas.clientWidth || window.innerWidth;
        height = canvas.clientHeight || window.innerHeight;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };

      const renderWave = (timeSec) => {
        ctx.clearRect(0, 0, width, height);
        const cx = width * 0.5;
        const horizon = height * 0.52;
        const fov = Math.min(width, height) * 0.85;

        for (let r = 0; r < rows; r++) {
          const v = r / (rows - 1);
          const z = 1.6 + v * 7.8;
          const depthScale = fov / (z * 4.2);
          const depthAlpha = Math.sin(v * Math.PI) * 0.65;

          for (let c = 0; c < cols; c++) {
            const u = (c / (cols - 1) - 0.5) * 2;
            const xWorld = u * 9.5;
            const wave =
              Math.sin(xWorld * 0.65 + timeSec * 0.75 + v * 3.4) * 0.42 +
              Math.cos(xWorld * 0.35 - timeSec * 0.48 + v * 2.2) * 0.3;
            const yWorld = 1.55 + wave;

            const px = cx + xWorld * depthScale;
            const py = horizon + yWorld * depthScale * 0.58;
            if (px < -10 || px > width + 10 || py < -10 || py > height + 10) continue;

            const radius = Math.max(0.85, (1.0 - v * 0.65) * 2.2);
            const isGold = (c * 7 + r * 13) % 11 === 0;
            const alpha = Math.max(0.04, Math.min(0.82, depthAlpha * (isGold ? 0.95 : 0.72)));

            ctx.fillStyle = isGold
              ? `rgba(245, 185, 66, ${alpha.toFixed(3)})`
              : `rgba(56, 219, 238, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      };

      resize();
      window.addEventListener('resize', resize, { passive: true });

      if (reducedMotion) {
        renderWave(4.2);
      } else {
        const start = performance.now();
        const tick = (now) => {
          renderWave((now - start) * 0.001);
          rafId = window.requestAnimationFrame(tick);
        };
        rafId = window.requestAnimationFrame(tick);
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) {
            window.cancelAnimationFrame(rafId);
          } else {
            rafId = window.requestAnimationFrame(tick);
          }
        });
      }
    }
  }

  // 4. Explainer Video overlay handoff & runtime display
  const video = document.getElementById('explainer-video');
  const overlay = document.getElementById('explainer-overlay');
  const durationEl = document.getElementById('explainer-duration');
  const errorEl = document.getElementById('explainer-error');

  if (video instanceof HTMLVideoElement && overlay instanceof HTMLButtonElement) {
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
      badge: 'Zone 01 · Intake & Storage',
      heading: 'Five grain silos feeding live production',
      description:
        'Silos Alpha through Epsilon hold raw wheat and corn with real-time capacity tracking, feeding the milling floor according to the active customer commitment.',
      specs: [
        ['Equipment', '5 Silos (Alpha, Beta, Gamma, Delta, Epsilon)'],
        ['Routing', 'Wheat to flour · Corn to semolina'],
        ['Interlock', 'Conserved batch genealogy & mass balance'],
      ],
      img: './media/hall-exterior.jpg',
      alt: 'Five silver grain silos standing beside the glass-walled milling hall.',
    },
    mills: {
      badge: 'Zone 02 · Milling Floor',
      heading: 'Four roller mills grinding under live telemetry',
      description:
        'Roller Mills R.M. 101 through 104 reduce grain stock on the main floor while tracking shaft RPM, bearing temperature, vibration, and maintenance headroom.',
      specs: [
        ['Equipment', '4 Roller Mills (R.M. 101 to 104)'],
        ['Telemetry', 'RPM, temperature, vibration & load tags'],
        ['Visual check', 'Direct inspection on the main hall floor'],
      ],
      img: './media/milling-floor.jpg',
      alt: 'Four verdigris roller mills aligned along the main MillOS factory floor.',
    },
    sifters: {
      badge: 'Zone 03 · Elevated Sifting',
      heading: 'Three plansifters grading flour at elevation',
      description:
        'Mounted nine metres above the milling floor, Plansifters A, B, and C oscillate continuously to separate and grade flour streams before pneumatic spouting down to packing.',
      specs: [
        ['Equipment', '3 Plansifters (A, B, C at y = 9m)'],
        ['Grade gate', 'Quality release controls outbound stock'],
        ['Access', 'Reachable via catwalk and ladder in walk mode'],
      ],
      img: './media/milling-floor.jpg',
      alt: 'Three elevated golden plansifters mounted above the milling floor.',
    },
    packers: {
      badge: 'Zone 04 · Packing & Dispatch',
      heading: 'Packer lines, crewed forklifts, and docked trucks',
      description:
        'Three high-speed packer lines bag flour at up to 42 bags a minute. Crewed forklifts move released pallets to docked trucks, crediting revenue only when the dispatch manifest departs.',
      specs: [
        ['Throughput', '3 Packer Lines · up to 42 bags/minute'],
        ['Logistics', '2 crewed forklifts & scheduled bay trucks'],
        ['Revenue rule', 'Credited only on departed dispatch manifest'],
      ],
      img: './media/delivery-ops.jpg',
      alt: 'MillOS order-to-dispatch view showing active flour delivery tracking beside the conveyor.',
    },
  };

  const zoneTabs = document.querySelectorAll('.zone-tab');
  const schematicNodes = document.querySelectorAll('.schematic-node');
  const zoneBadge = document.getElementById('zone-badge');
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

    if (zoneBadge) zoneBadge.textContent = data.badge;
    if (zoneHeading) zoneHeading.textContent = data.heading;
    if (zoneDescription) zoneDescription.textContent = data.description;
    if (zoneImage instanceof HTMLImageElement) {
      zoneImage.src = data.img;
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
      src: './media/milling-floor.jpg',
      alt: 'Inside the MillOS milling hall showing four verdigris roller mills, elevated golden plansifters, conveyors, and the soundtrack dock.',
      title: 'Milling Hall & Elevated Plansifters',
      caption:
        'Real-time roller mills, oscillating sifters, conveyor streams, and the built-in eight-track soundtrack dock.',
    },
    delivery: {
      src: './media/delivery-ops.jpg',
      alt: 'MillOS live order-to-dispatch panel tracking Strong White Bread Flour beside the moving conveyor.',
      title: 'Order-to-Dispatch Execution',
      caption:
        'Every commercial order tracks recipe routing, quality inspection release, and departed truck manifests.',
    },
    dusk: {
      src: './media/hall-dusk.jpg',
      alt: 'The MillOS glass milling hall illuminated from within at dusk beneath mountains and the hillside castle.',
      title: 'Dusk Operations Across the Valley',
      caption:
        'Dynamic time-of-day and weather lighting across the glazed hall, yard floodlights, silos, and surrounding hills.',
    },
    planner: {
      src: './media/logistics-planner.jpg',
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
        galleryImg.src = shot.src;
        galleryImg.alt = shot.alt;
      }
      if (galleryTitle) galleryTitle.textContent = shot.title;
      if (galleryCaption) galleryCaption.textContent = shot.caption;
    });
  });
})();
