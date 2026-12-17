export type StationId =
  | 'overview'
  | 'pendulum'
  | 'spring'
  | 'optics'
  | 'circuits'
  | 'thermodynamics';

export type LightingMode = 'daylight' | 'lab' | 'darkroom';

export type CameraMode = 'orbit' | 'walk';

export interface StationMeta {
  id: StationId;
  shortTitle: string;
  title: string;
  subtitle: string;
  accentColor: string;
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  formula: string;
  description: string;
}

export interface TelemetryItem {
  label: string;
  value: string;
  unit?: string;
  highlight?: boolean;
}

export interface StationControl {
  id: string;
  type: 'slider' | 'toggle' | 'select' | 'button' | 'button-group';
  label: string;
  value?: number | boolean | string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { value: string; label: string }[];
  variant?: 'primary' | 'danger' | 'secondary';
}

export interface GraphSeries {
  label: string;
  color: string;
  data: number[];
  min: number;
  max: number;
  unit: string;
}

export interface StationSnapshot {
  telemetry: TelemetryItem[];
  controls: StationControl[];
  graph?: {
    title: string;
    series: GraphSeries[];
  };
  hint?: string;
}

export interface InteractiveHandle {
  mesh: import('three').Object3D;
  stationId: StationId;
  cursor: 'pointer' | 'grab';
  tooltip: string;
  onClick?: () => void;
  onDragStart?: (hitPoint: import('three').Vector3) => void;
  onDrag?: (hitPoint: import('three').Vector3, ray: import('three').Ray) => void;
  onDragEnd?: () => void;
}

