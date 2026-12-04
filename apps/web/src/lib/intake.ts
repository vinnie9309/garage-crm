import type { VehicleDetail } from '../api/types';

/** The one-step new work order form: the car, its owner and the job. */
export type IntakeFields = {
  plate: string;
  make: string;
  model: string;
  ownerName: string;
  phone: string;
  complaint: string;
};

/** A saved customer the form was filled in from. */
export interface SavedOwner {
  id: string;
  name: string;
}

export const emptyIntake = (complaint = ''): IntakeFields => ({ plate: '', make: '', model: '', ownerName: '', phone: '', complaint });

/** The form filled in from a saved car and its owner, keeping what was typed about the job. */
export const intakeFromVehicle = (v: VehicleDetail, complaint = ''): IntakeFields => ({
  plate: v.plate ?? '',
  make: v.make,
  model: v.model ?? '',
  ownerName: v.customer.name,
  phone: v.customer.phone ?? '',
  complaint,
});

/**
 * The body for POST /work-orders/intake. The owner stays the saved customer only
 * while the name is theirs: another name is a new customer, and the car moves to them.
 */
export function intakeBody(f: IntakeFields, mileage: number | string, vehicleId: string | undefined, owner: SavedOwner | null) {
  const name = f.ownerName.trim();
  return {
    vehicle: { id: vehicleId, plate: f.plate.trim() || null, make: f.make.trim(), model: f.model.trim() || null },
    owner: { id: owner?.name === name ? owner.id : undefined, name, phone: f.phone.trim() || null },
    complaint: f.complaint,
    mileageInKm: mileage === '' ? null : Number(mileage),
  };
}
