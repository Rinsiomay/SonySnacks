import type { ReactNode } from "react";

import { snackKind, type SnackKind } from "@/lib/snack-kind";

import styles from "./landing.module.css";

// Ilustrasi pengganti foto, satu per jenis camilan. Alas cokelat dan latar krem sama untuk semua jenis.
const gold = "#f3c56b";
const toast = "#d9913f";
const crust = "#a6531e";
const pale = "#fbe3b0";
const chili = "var(--color-asah-action-strong)";
const leaf = "var(--color-asah-success)";

const at = (x: number, y: number, turn = 0) => `translate(${x} ${y}) rotate(${turn})`;

function Peanut({ place }: { place: string }) {
  return (
    <g transform={place}>
      <path d="M-52 0c0-24 18-34 34-30 10 3 26 3 36 0 18-5 36 6 36 30s-18 35-36 30c-10-3-26-3-36 0-16 4-34-6-34-30Z" fill={gold} />
      <path d="M-38-8c10-8 20-8 30-3M12-13c10-4 20-2 28 5M-36 9c10 7 20 7 30 3M12 13c10 4 20 2 28-5" fill="none" stroke={toast} strokeWidth="4" strokeLinecap="round" />
    </g>
  );
}

function Chip({ place, fill }: { place: string; fill: string }) {
  return (
    <g transform={place}>
      <path d="M-50 2C-54-28-26-50 4-48S54-24 50 6 22 50-6 48-46 30-50 2Z" fill={crust} transform="translate(4 5)" />
      <path d="M-50 2C-54-28-26-50 4-48S54-24 50 6 22 50-6 48-46 30-50 2Z" fill={fill} />
      <path d="M-36 0C-38-20-18-36 4-34" fill="none" stroke={pale} strokeWidth="5" strokeLinecap="round" />
      <path d="M-16-8l9 4M12-18l7 6M20 10l9-5M-8 18l8 6M-26 14l5 6M4 2l7-3" stroke={chili} strokeWidth="5" strokeLinecap="round" />
    </g>
  );
}

function Cracker({ place, fill }: { place: string; fill: string }) {
  return (
    <g transform={place}>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((turn) => (
        <circle key={turn} cx="38" r="24" fill={fill} transform={`rotate(${turn})`} />
      ))}
      <circle r="44" fill={fill} />
      <path d="M0 0c6-10 20-2 16 10S-8 26-18 14-18-22 0-26s38 10 38 28" fill="none" stroke={toast} strokeWidth="5" strokeLinecap="round" />
    </g>
  );
}

function Macaroni({ place, stroke }: { place: string; stroke: string }) {
  return (
    <g transform={place}>
      <path d="M-40 18C-34-22 34-22 40 18" fill="none" stroke={stroke} strokeWidth="34" />
      <path d="M-24-14C-10-22 10-22 24-14" fill="none" stroke={pale} strokeWidth="5" strokeLinecap="round" />
      {[-40, 40].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="18" rx="18" ry="9" fill={pale} />
          <ellipse cx={x} cy="18" rx="10" ry="4.5" fill={crust} />
        </g>
      ))}
    </g>
  );
}

function Stick({ place }: { place: string }) {
  return (
    <g transform={place}>
      <rect x="-78" y="-15" width="156" height="30" rx="9" fill={pale} stroke={toast} strokeWidth="3" />
      <path d="M-54-4l12 5M-22 6l10-6M8-6l9 7M36 5l12-5M60-5l6 7" stroke={leaf} strokeWidth="6" strokeLinecap="round" />
    </g>
  );
}

const drawings: Record<SnackKind, ReactNode> = {
  kacang: (
    <>
      <Peanut place={at(142, 176, -24)} />
      <Peanut place={at(258, 182, 18)} />
      <Peanut place={at(202, 118, 8)} />
    </>
  ),
  keripik: (
    <>
      <Chip place={at(130, 164)} fill={toast} />
      <Chip place={at(270, 168, 130)} fill={toast} />
      <Chip place={at(202, 136, 40)} fill={gold} />
    </>
  ),
  kerupuk: (
    <>
      <Cracker place={at(134, 160)} fill={pale} />
      <Cracker place={at(258, 146, 70)} fill={gold} />
    </>
  ),
  makaroni: (
    <>
      <Macaroni place={at(128, 172, -62)} stroke={toast} />
      <Macaroni place={at(262, 178, 200)} stroke={toast} />
      <Macaroni place={at(204, 108, 24)} stroke={gold} />
    </>
  ),
  basreng: (
    <>
      <Stick place={at(176, 190, -6)} />
      <Stick place={at(236, 162, 14)} />
      <Stick place={at(188, 122, -22)} />
    </>
  ),
  camilan: (
    <>
      <path d="M140 66h120l-8 16c10 40 10 88 0 126H148c-10-38-10-86 0-126Z" fill={gold} />
      <path d="M148 82h104M148 194h104" stroke={toast} strokeWidth="5" />
      <circle cx="200" cy="138" r="30" fill={pale} />
      <path d="M186 138c4-12 24-12 28 0" fill="none" stroke={toast} strokeWidth="8" strokeLinecap="round" />
    </>
  ),
};

export function ProductIllustration({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 400 300" className={styles.illustration} aria-hidden="true" focusable="false">
      <rect y="210" width="400" height="90" fill={crust} />
      <ellipse cx="200" cy="214" rx="132" ry="14" fill="#8a4115" />
      <g className={styles.illustrationSnack}>{drawings[snackKind(name)]}</g>
    </svg>
  );
}
