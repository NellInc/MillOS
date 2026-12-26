import {
  endOfTravel,
  fineStock,
  gateClears,
  gateTravel,
  heightOverScreen,
  modelGateCycle,
  sampleSackFill,
  sampleTravel,
  STOCK_COUNT,
} from '../../../simulation/inspectionSample';

const lanes = Array.from({ length: STOCK_COUNT }, (_, i) => i);

/** Seen edge-on, the lower tray is visible even on a phone. Each mark is
 * one of the actual sample lanes, including while it falls past the mesh. */
export function SieveSample({ progress }: { progress: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 260 68" className="mx-auto w-full max-w-72">
      <path d="M6 33h188v29H6zM200 33h54v29h-54z" fill="#142f3d" />
      <path d="M6 33v29h188V33m6 0v29h54V33" fill="none" stroke="#769ba6" strokeWidth="2" />
      <path d="M6 63h188m6 0h54" stroke="#ba8a50" strokeWidth="3" />
      <path d="M6 9v16h203" fill="none" stroke="#bf9055" strokeWidth="3" />
      <path d="M12 24h195" stroke="#b7d5d8" strokeWidth="4" strokeDasharray="2 4" />
      <path d="M12 26h195" stroke="#132430" strokeWidth="2" strokeDasharray="2 4" />
      {lanes.map((i) => {
        const t = sampleTravel(progress, i);
        const fine = fineStock('sifter', i);
        const height = heightOverScreen(t, i);
        const drop = Math.max(0, -height);
        // Fines land at their own mesh openings. Flakes fan out past the lip.
        const end = endOfTravel(i);
        const offset = ((i * 19) % STOCK_COUNT) / STOCK_COUNT - 0.5;
        const x = fine
          ? 23 + Math.min(t, end) * 241 + offset * 17 * Math.max(0, 1 - t / end)
          : 23 + Math.min(t, end) * 216 + offset * 16 + (22 + offset * 20) * Math.sqrt(drop);
        const y = 24 - height * 45 - (i % 5) * (height > 0 ? 22 * height : 2 * drop);
        return fine ? (
          <circle key={i} cx={x} cy={y} r="1.7" fill="#fff2ce" />
        ) : (
          <path
            key={i}
            transform={`translate(${x} ${y}) rotate(${(i % 7) * 8 - 24 + drop * 85})`}
            d="M-4 0 -1 -2 4 -1 3 1 -2 2Z"
            fill="#efaa53"
            stroke="#925526"
            strokeWidth=".7"
          />
        );
      })}
    </svg>
  );
}

/** A section through the hopper and sack. The gate is shown at 50 units
 * per model metre, including the 0.44 m opening and 0.75 m sliding plate. */
export function GateSample({ progress }: { progress: number }) {
  const cycle = modelGateCycle(progress);
  const fill = sampleSackFill(progress);
  const top = 78 - 22 * fill;
  return (
    <svg aria-hidden="true" viewBox="0 0 240 86" className="mx-auto w-full max-w-64">
      <path d="M42 3h120l-49 25H91Z" fill="#294959" stroke="#92b5bc" strokeWidth="2" />
      <path
        d={`M${50 + fill * 23} ${6 + fill * 12}h${104 - fill * 46}L112 27H92Z`}
        fill="#ffedc6"
      />
      <path d="M40 3h124M47 37h124" stroke="#cb9551" strokeWidth="3" />
      <path d="M91 35v15h22V35" fill="#1f3b46" stroke="#8eadb5" strokeWidth="2" />
      <g transform={`translate(${gateTravel(cycle) * 50} 0)`}>
        <path d="M120 31h56" stroke="#86a2ad" strokeWidth="3" />
        <rect x="83.25" y="28" width="37.5" height="6" rx="1" fill="#e4b362" />
        <path d="M84 29h35" stroke="#fff1be" />
        <path d="M120 26v10" stroke="#d59345" strokeWidth="4" />
      </g>
      <path d="M161 25h51v12h-51z" fill="#376a73" stroke="#8cadb3" />
      <path d="M166 25v12m41-12v12" stroke="#efbd70" strokeWidth="3" />
      <path
        d="M85 46h34l8 8 2 22-4 5H79l-4-5 2-22Z"
        fill="#493a2d"
        stroke="#dbb278"
        strokeWidth="2"
      />
      {gateClears(cycle) && <path d={`M92 26h20L107 ${top}H97Z`} fill="#ffedc6" />}
      {fill > 0 && <path d={`M79 ${top}q23 ${-7 * fill} 46 0V78H79Z`} fill="#ffedc6" />}
      <path d="M83 47h38M77 76h50" stroke="#e2b174" strokeWidth="3" />
      <path d="M78 77h48" stroke="#875a36" strokeDasharray="2 2" />
    </svg>
  );
}
