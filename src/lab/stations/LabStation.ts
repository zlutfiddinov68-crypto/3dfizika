import * as THREE from 'three';
import { InteractiveHandle, StationId, StationSnapshot } from '../../types';

export interface LabStation {
  readonly id: StationId;
  readonly group: THREE.Group;
  readonly labelPosition: THREE.Vector3;
  getInteractiveHandles(): InteractiveHandle[];
  update(dt: number, elapsed: number, showVectors: boolean): void;
  getSnapshot(): StationSnapshot;
  handleControl(id: string, value: number | boolean | string): void;
}

