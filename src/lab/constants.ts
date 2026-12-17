import { StationId, StationMeta } from '../types';

export const BENCH_TOP_Y = 0.86;
export const ROOM_WIDTH = 10.4;
export const ROOM_DEPTH = 8.8;
export const ROOM_HEIGHT = 3.85;

export const BENCH_POSITIONS = {
  mechanics: { x: -2.15, z: 0.85 },
  circuits: { x: 2.15, z: 0.85 },
  optics: { x: -2.15, z: -1.55 },
  thermo: { x: 2.15, z: -1.55 },
} as const;

export const STATIONS: Record<StationId, StationMeta> = {
  overview: {
    id: 'overview',
    shortTitle: 'Umumiy xona',
    title: '3D Fizika Laboratoriyasi',
    subtitle: 'Barcha stendlarning umumiy ko‘rinishi',
    accentColor: '#38bdf8',
    cameraPosition: [0.0, 2.55, 3.82],
    cameraTarget: [0.0, 1.24, -0.95],
    formula: 'F = ma  |  E = mc²  |  ΔU = Q - A',
    description:
      'Sichqoncha bilan 3D xonani aylantiring, istalgan stol yoki asbobni bosing yoxud pastki paneldan tajriba stendini tanlang.',
  },
  pendulum: {
    id: 'pendulum',
    shortTitle: '1. Mayatnik',
    title: 'Matematik Mayatnik Stendi',
    subtitle: 'Garmonik tebranish va gravitatsiya',
    accentColor: '#f59e0b',
    cameraPosition: [-2.68, 1.56, 2.15],
    cameraTarget: [-2.65, 1.28, 0.85],
    formula: 'T = 2π √(L / g)',
    description:
      'Sharchani sichqoncha bilan 3D da tortib qo‘yib yuboring! Fotodatchik har bir o‘tishni qayd etadi va davrni o‘lchaydi.',
  },
  spring: {
    id: 'spring',
    shortTitle: '2. Prujina',
    title: 'Guk Qonuni va Prujinali Mayatnik',
    subtitle: 'Elastiklik kuchi va so‘nuvchi tebranish',
    accentColor: '#10b981',
    cameraPosition: [-1.52, 1.52, 2.12],
    cameraTarget: [-1.62, 1.24, 0.85],
    formula: 'F = -k·x   |   T = 2π √(m / k)',
    description:
      'Yuklarni 3D da pastga torting yoki massani o‘zgartiring. Kimograf barabani tebranish grafigini jonli chizadi.',
  },
  optics: {
    id: 'optics',
    shortTitle: '3. Optika',
    title: 'Lazer, Linza va Prizma Stendi',
    subtitle: 'Nur sinishi (Snellius) va dispersiya',
    accentColor: '#f43f5e',
    cameraPosition: [-2.06, 1.44, -0.22],
    cameraTarget: [-2.12, 1.07, -1.55],
    formula: 'n₁·sin(θ₁) = n₂·sin(θ₂)   |   1/f = 1/d + 1/f′',
    description:
      'Linzani rels bo‘ylab suring yoki prizmani aylantiring. Qorong‘i xona rejimida lazer nuri yanada yorqin ko‘rinadi!',
  },
  circuits: {
    id: 'circuits',
    shortTitle: '4. Elektr',
    title: 'Elektr Zanjiri va Elektromagnit Induksiya',
    subtitle: 'Om qonuni, Faradey induksiyasi va Ossillograf',
    accentColor: '#38bdf8',
    cameraPosition: [2.15, 1.55, 2.18],
    cameraTarget: [2.15, 1.12, 0.84],
    formula: 'I = U / R   |   ε = -N · (dΦ / dt)',
    description:
      'Rubilnikni bosing, reostatni suring va doimiy magnitni mis g‘altak ichidan harakatlantirib induksiya tokini hosil qiling!',
  },
  thermodynamics: {
    id: 'thermodynamics',
    shortTitle: '5. Termodinamika',
    title: 'Ideal Gaz Qonunlari va Porshen Kamerasi',
    subtitle: 'Molekulyar-kinetik nazariya (MKN)',
    accentColor: '#a855f7',
    cameraPosition: [2.15, 1.52, -0.22],
    cameraTarget: [2.12, 1.22, -1.55],
    formula: 'P·V = ν·R·T   |   Eₖ = (3/2)·k_B·T',
    description:
      'Haroratni oshiring yoki porshenga yuk qo‘ying: 3D gaz molekulalari tezligi va bosim manometrini jonli kuzating.',
  },
};

export const STATION_ORDER: StationId[] = [
  'overview',
  'pendulum',
  'spring',
  'optics',
  'circuits',
  'thermodynamics',
];
